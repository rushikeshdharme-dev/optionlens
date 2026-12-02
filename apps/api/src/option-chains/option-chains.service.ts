import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { UploadOptionChainDto } from './dto/upload-option-chain.dto';
import { ListSnapshotsDto, OptionQuotesDto } from './dto/query-option-chains.dto';
import { OptionChainSnapshot } from './schemas/option-chain-snapshot.schema';

const REQUIRED_COLUMNS = ['symbol', 'expiry', 'strike', 'type', 'ltp', 'bid', 'ask', 'oi'] as const;

interface ParsedContract {
  rowNumber: number;
  symbol: string;
  expiry: Date;
  strike: number;
  type: 'CE' | 'PE';
  ltp: number;
  bid: number;
  ask: number;
  oi: number;
}

export interface StoredContract {
  strike: number;
  type: 'CE' | 'PE';
  ltp: number;
  bid: number;
  ask: number;
  oi: number;
}

export interface StoredSnapshot {
  _id: { toString(): string };
  symbol: string;
  expiry: Date;
  spotPrice: number;
  lotSize: number;
  snapshotTime: Date;
  contracts: StoredContract[];
}

@Injectable()
export class OptionChainsService {
  constructor(
    @InjectModel(OptionChainSnapshot.name)
    private readonly snapshotModel: Model<OptionChainSnapshot>,
  ) {}

  async upload(
    csv: string,
    metadata: UploadOptionChainDto,
    userId: string,
  ): Promise<{ id: string; contractCount: number }> {
    const contracts = parseCsv(csv);
    const firstContract = contracts[0]!;

    for (const contract of contracts) {
      if (
        contract.symbol !== firstContract.symbol ||
        contract.expiry.getTime() !== firstContract.expiry.getTime()
      ) {
        throw new BadRequestException(
          `CSV row ${contract.rowNumber}: all rows must use the same symbol and expiry.`,
        );
      }
    }

    const snapshot = await this.snapshotModel.create({
      userId,
      symbol: firstContract.symbol,
      expiry: firstContract.expiry,
      spotPrice: metadata.spotPrice,
      lotSize: metadata.lotSize,
      snapshotTime: new Date(metadata.snapshotTime),
      contracts: contracts.map((contract) => ({
        strike: contract.strike,
        type: contract.type,
        ltp: contract.ltp,
        bid: contract.bid,
        ask: contract.ask,
        oi: contract.oi,
      })),
    });
    return { id: snapshot.id, contractCount: contracts.length };
  }

  async listSnapshots(userId: string, query: ListSnapshotsDto): Promise<StoredSnapshot[]> {
    const filter = { userId, ...(query.symbol === undefined ? {} : { symbol: query.symbol }) };
    return (await this.snapshotModel
      .find(filter)
      .sort({ snapshotTime: -1 })
      .lean()) as unknown as StoredSnapshot[];
  }

  async latestSnapshot(userId: string, symbol: string): Promise<StoredSnapshot> {
    const snapshot = await this.findLatestSnapshot(userId, symbol);
    if (snapshot === null) {
      throw new NotFoundException('No option-chain snapshot was found for this symbol.');
    }
    return snapshot;
  }

  async optionQuotes(
    userId: string,
    query: OptionQuotesDto,
  ): Promise<{
    snapshotId: string;
    symbol: string;
    expiry: Date;
    snapshotTime: Date;
    options: StoredContract[];
  }> {
    const snapshot = await this.findLatestSnapshot(userId, query.symbol, query.expiry);
    if (snapshot === null) {
      throw new NotFoundException('No option-chain snapshot matched the supplied filters.');
    }
    return {
      snapshotId: snapshot._id.toString(),
      symbol: snapshot.symbol,
      expiry: snapshot.expiry,
      snapshotTime: snapshot.snapshotTime,
      options: snapshot.contracts.filter(
        (contract) => query.type === undefined || contract.type === query.type,
      ),
    };
  }

  async selectedContract(
    userId: string,
    snapshotId: string,
    strike: number,
    type: 'CE' | 'PE',
  ): Promise<StoredContract> {
    const snapshot = (await this.snapshotModel
      .findOne({ _id: snapshotId, userId })
      .lean()) as unknown as StoredSnapshot | null;
    if (snapshot === null) {
      throw new NotFoundException('The selected option-chain snapshot was not found.');
    }
    const contract = snapshot.contracts.find(
      (candidate) => candidate.strike === strike && candidate.type === type,
    );
    if (contract === undefined) {
      throw new NotFoundException(
        `No ${type} contract exists at strike ${strike} in the selected snapshot.`,
      );
    }
    return contract;
  }

  async snapshotForUser(userId: string, snapshotId: string): Promise<StoredSnapshot> {
    const snapshot = (await this.snapshotModel
      .findOne({ _id: snapshotId, userId })
      .lean()) as unknown as StoredSnapshot | null;
    if (snapshot === null) {
      throw new NotFoundException('The selected option-chain snapshot was not found.');
    }
    return snapshot;
  }

  private async findLatestSnapshot(
    userId: string,
    symbol: string,
    expiry?: string,
  ): Promise<StoredSnapshot | null> {
    const filter = {
      userId,
      symbol,
      ...(expiry === undefined ? {} : { expiry: new Date(`${expiry}T00:00:00.000Z`) }),
    };
    return (await this.snapshotModel
      .findOne(filter)
      .sort({ snapshotTime: -1 })
      .lean()) as unknown as StoredSnapshot | null;
  }
}

function parseCsv(csv: string): ParsedContract[] {
  const lines = csv
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '');
  if (lines.length < 2) {
    throw new BadRequestException('CSV row 1: a header and at least one data row are required.');
  }

  const headers = parseCsvRow(lines[0]!, 1).map((header) => header.trim().toLowerCase());
  const missing = REQUIRED_COLUMNS.filter((column) => !headers.includes(column));
  if (missing.length > 0) {
    throw new BadRequestException(`CSV row 1: missing required column(s): ${missing.join(', ')}.`);
  }
  const columnIndex = Object.fromEntries(headers.map((header, index) => [header, index]));
  const duplicateKeys = new Set<string>();

  return lines.slice(1).map((line, index) => {
    const rowNumber = index + 2;
    const values = parseCsvRow(line, rowNumber);
    if (values.length !== headers.length) {
      throw new BadRequestException(`CSV row ${rowNumber}: expected ${headers.length} column(s).`);
    }
    const value = (column: (typeof REQUIRED_COLUMNS)[number]): string =>
      values[columnIndex[column]!]!.trim();
    const symbol = value('symbol');
    if (symbol === '') {
      throw new BadRequestException(`CSV row ${rowNumber}: symbol is required.`);
    }
    const expiry = parseExpiry(value('expiry'), rowNumber);
    const strike = parseNonNegativeNumber(value('strike'), 'strike', rowNumber);
    const type = value('type').toUpperCase();
    if (type !== 'CE' && type !== 'PE') {
      throw new BadRequestException(`CSV row ${rowNumber}: type must be CE or PE.`);
    }
    const ltp = parseNonNegativeNumber(value('ltp'), 'ltp', rowNumber);
    const bid = parseNonNegativeNumber(value('bid'), 'bid', rowNumber);
    const ask = parseNonNegativeNumber(value('ask'), 'ask', rowNumber);
    const oi = parseNonNegativeNumber(value('oi'), 'oi', rowNumber);
    if (bid > ask) {
      throw new BadRequestException(`CSV row ${rowNumber}: bid cannot be higher than ask.`);
    }
    const key = `${strike}:${type}`;
    if (duplicateKeys.has(key)) {
      throw new BadRequestException(
        `CSV row ${rowNumber}: duplicate strike and type combination (${key}).`,
      );
    }
    duplicateKeys.add(key);
    return { rowNumber, symbol, expiry, strike, type, ltp, bid, ask, oi };
  });
}

function parseCsvRow(row: string, rowNumber: number): string[] {
  const values: string[] = [];
  let value = '';
  let quoted = false;
  for (let index = 0; index < row.length; index += 1) {
    const character = row[index]!;
    if (character === '"') {
      if (quoted && row[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === ',' && !quoted) {
      values.push(value);
      value = '';
    } else {
      value += character;
    }
  }
  if (quoted) {
    throw new BadRequestException(`CSV row ${rowNumber}: unterminated quoted value.`);
  }
  values.push(value);
  return values;
}

function parseNonNegativeNumber(value: string, column: string, rowNumber: number): number {
  const number = Number(value);
  if (value === '' || !Number.isFinite(number) || number < 0) {
    throw new BadRequestException(`CSV row ${rowNumber}: ${column} must be a non-negative number.`);
  }
  return number;
}

function parseExpiry(value: string, rowNumber: number): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BadRequestException(`CSV row ${rowNumber}: expiry must use YYYY-MM-DD format.`);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException(`CSV row ${rowNumber}: expiry must be a valid calendar date.`);
  }
  return date;
}
