import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { analyzeExpiryPayoff, analyzeStrategyToday, type OptionLeg } from '@optionlens/engine';
import { PrismaService } from '../prisma/prisma.service';
import { OptionChainsService } from '../option-chains/option-chains.service';
import {
  CreateStrategyDto,
  CreateStrategyLegDto,
  StrategyPresetDto,
} from './dto/create-strategy.dto';

@Injectable()
export class StrategiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly optionChains: OptionChainsService,
  ) {}

  async create(userId: string, dto: CreateStrategyDto) {
    validatePreset(dto.preset, dto.legs);
    const pricedLegs = await Promise.all(
      dto.legs.map(async (leg) => {
        const contract = await this.optionChains.selectedContract(
          userId,
          dto.snapshotId,
          leg.strike,
          leg.type,
        );
        return {
          side: leg.side,
          type: leg.type,
          strike: leg.strike,
          lots: leg.lots,
          entryPrice: contract.ltp,
        };
      }),
    );

    return this.prisma.strategy.create({
      data: {
        userId,
        name: dto.name,
        snapshotId: dto.snapshotId,
        preset: dto.preset,
        legs: { create: pricedLegs },
      },
      include: { legs: true },
    });
  }

  list(userId: string) {
    return this.prisma.strategy.findMany({
      where: { userId },
      include: { legs: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(userId: string, id: string) {
    const strategy = await this.prisma.strategy.findFirst({
      where: { id, userId },
      include: { legs: true },
    });
    if (strategy === null) {
      throw new NotFoundException('Strategy not found.');
    }
    return strategy;
  }

  async remove(userId: string, id: string): Promise<void> {
    const deleted = await this.prisma.strategy.deleteMany({ where: { id, userId } });
    if (deleted.count === 0) {
      throw new NotFoundException('Strategy not found.');
    }
  }

  async analysis(userId: string, id: string) {
    const strategy = await this.findOne(userId, id);
    const snapshot = await this.optionChains.snapshotForUser(userId, strategy.snapshotId);
    const expiryDate = snapshot.expiry.toISOString().slice(0, 10);
    const contractsByKey = new Map(
      snapshot.contracts.map((contract) => [`${contract.strike}:${contract.type}`, contract]),
    );
    const expiryLegs: OptionLeg[] = strategy.legs.map((leg) => ({
      side: leg.side as 'BUY' | 'SELL',
      type: leg.type as 'CE' | 'PE',
      strike: leg.strike,
      premium: leg.entryPrice,
      lots: leg.lots,
      lotSize: snapshot.lotSize,
    }));
    const spotPrices = buildSpotPrices(
      snapshot.spotPrice,
      strategy.legs.map((leg) => leg.strike),
    );

    try {
      const today = analyzeStrategyToday({
        spot: snapshot.spotPrice,
        snapshotTime: snapshot.snapshotTime,
        expiryDate,
        spotPrices,
        legs: strategy.legs.map((leg) => {
          const contract = contractsByKey.get(`${leg.strike}:${leg.type}`);
          if (contract === undefined) {
            throw new NotFoundException(
              `The ${leg.type} contract at strike ${leg.strike} is missing from the saved snapshot.`,
            );
          }
          return {
            side: leg.side as 'BUY' | 'SELL',
            type: leg.type as 'CE' | 'PE',
            strike: leg.strike,
            premium: leg.entryPrice,
            ltp: contract.ltp,
            lots: leg.lots,
            lotSize: snapshot.lotSize,
          };
        }),
      });
      const expiryPayoff = analyzeExpiryPayoff(expiryLegs, spotPrices);

      return {
        strategy: { id: strategy.id, name: strategy.name, preset: strategy.preset },
        snapshot: {
          id: strategy.snapshotId,
          symbol: snapshot.symbol,
          expiry: snapshot.expiry,
          snapshotTime: snapshot.snapshotTime,
          spotPrice: snapshot.spotPrice,
          lotSize: snapshot.lotSize,
        },
        legs: strategy.legs.map((leg, index) => ({
          side: leg.side,
          type: leg.type,
          strike: leg.strike,
          lots: leg.lots,
          entryPrice: leg.entryPrice,
          marketPrice: contractsByKey.get(`${leg.strike}:${leg.type}`)!.ltp,
          ...today.legs[index]!,
        })),
        netGreeks: today.greeks,
        breakevens: expiryPayoff.breakevens,
        maximumProfit: expiryPayoff.maximumProfit,
        maximumLoss: expiryPayoff.maximumLoss,
        expiryPayoff: expiryPayoff.payoffs,
        todayTheoreticalPnl: today.theoreticalPnl,
      };
    } catch (error: unknown) {
      if (error instanceof RangeError) {
        throw new BadRequestException(
          'The saved snapshot cannot be analysed because it is at or after expiry.',
        );
      }
      throw error;
    }
  }
}

function buildSpotPrices(spot: number, strikes: number[]): number[] {
  const minimum = Math.max(0.01, Math.min(spot * 0.5, Math.min(...strikes) * 0.8));
  const maximum = Math.max(spot * 1.5, Math.max(...strikes) * 1.2);
  const steps = 20;
  const curve = Array.from(
    { length: steps + 1 },
    (_, index) => minimum + ((maximum - minimum) * index) / steps,
  );
  return [...new Set([...curve, spot, ...strikes])].sort((left, right) => left - right);
}

function validatePreset(preset: StrategyPresetDto | undefined, legs: CreateStrategyLegDto[]): void {
  if (preset === undefined) {
    return;
  }
  const invalid = (): never => {
    throw new BadRequestException(`Legs do not match the ${preset} preset.`);
  };
  if (preset === StrategyPresetDto.BullCallSpread) {
    if (
      legs.length !== 2 ||
      legs[0]!.side !== 'BUY' ||
      legs[0]!.type !== 'CE' ||
      legs[1]!.side !== 'SELL' ||
      legs[1]!.type !== 'CE' ||
      legs[0]!.strike >= legs[1]!.strike
    )
      invalid();
    return;
  }
  if (preset === StrategyPresetDto.LongStraddle) {
    if (
      legs.length !== 2 ||
      legs.some((leg) => leg.side !== 'BUY') ||
      legs[0]!.strike !== legs[1]!.strike ||
      new Set(legs.map((leg) => leg.type)).size !== 2
    )
      invalid();
    return;
  }
  if (
    legs.length !== 4 ||
    legs[0]!.side !== 'BUY' ||
    legs[0]!.type !== 'PE' ||
    legs[1]!.side !== 'SELL' ||
    legs[1]!.type !== 'PE' ||
    legs[2]!.side !== 'SELL' ||
    legs[2]!.type !== 'CE' ||
    legs[3]!.side !== 'BUY' ||
    legs[3]!.type !== 'CE' ||
    !(
      legs[0]!.strike < legs[1]!.strike &&
      legs[1]!.strike < legs[2]!.strike &&
      legs[2]!.strike < legs[3]!.strike
    )
  )
    invalid();
}
