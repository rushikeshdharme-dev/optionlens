import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Model } from 'mongoose';
import { OptionChainSnapshot } from './schemas/option-chain-snapshot.schema';
import { OptionChainsService } from './option-chains.service';

const validCsv = `symbol,expiry,strike,type,ltp,bid,ask,oi
NIFTY,2026-01-29,22000,CE,120.5,119,121,5000
NIFTY,2026-01-29,22000,PE,100,99,101,4500`;

describe('OptionChainsService', () => {
  const snapshotModel = { create: jest.fn() } as unknown as Model<OptionChainSnapshot>;
  const service = new OptionChainsService(snapshotModel);
  const metadata = {
    spotPrice: 22050,
    lotSize: 75,
    snapshotTime: '2026-01-01T04:00:00.000Z',
  };

  beforeEach(() => jest.clearAllMocks());

  it('stores a valid option-chain snapshot', async () => {
    snapshotModel.create = jest.fn().mockResolvedValue({ id: 'snapshot-1' });

    await expect(service.upload(validCsv, metadata, 'user-1')).resolves.toEqual({
      id: 'snapshot-1',
      contractCount: 2,
    });
    expect((snapshotModel.create as jest.Mock).mock.calls[0]![0]).toMatchObject({
      userId: 'user-1',
      symbol: 'NIFTY',
      lotSize: 75,
      contracts: [
        { strike: 22000, type: 'CE' },
        { strike: 22000, type: 'PE' },
      ],
    });
  });

  it.each([
    [
      'negative price',
      validCsv.replace('120.5', '-1'),
      'CSV row 2: ltp must be a non-negative number.',
    ],
    [
      'crossed quote',
      validCsv.replace('119,121', '122,121'),
      'CSV row 2: bid cannot be higher than ask.',
    ],
    [
      'duplicate strike and type',
      validCsv.replace('22000,PE', '22000,CE'),
      'CSV row 3: duplicate strike and type combination (22000:CE).',
    ],
    [
      'unterminated quoted value',
      `${validCsv}\n"NIFTY,2026-01-29,22100,CE,1,1,1,1`,
      'CSV row 4: unterminated quoted value.',
    ],
  ])('rejects a %s row with its CSV row number', async (_case, csv, message) => {
    await expect(service.upload(csv, metadata, 'user-1')).rejects.toEqual(
      new BadRequestException(message),
    );
  });

  it('filters quoted options by type from the user latest matching snapshot', async () => {
    const snapshot = {
      _id: { toString: () => 'snapshot-1' },
      symbol: 'NIFTY',
      expiry: new Date('2026-01-29T00:00:00.000Z'),
      snapshotTime: new Date('2026-01-01T04:00:00.000Z'),
      contracts: [
        { strike: 22000, type: 'CE', ltp: 120.5, bid: 119, ask: 121, oi: 5000 },
        { strike: 22000, type: 'PE', ltp: 100, bid: 99, ask: 101, oi: 4500 },
      ],
    };
    const findOne = jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(snapshot) }),
    });
    (snapshotModel as unknown as { findOne: jest.Mock }).findOne = findOne;

    await expect(
      service.optionQuotes('user-1', { symbol: 'NIFTY', type: 'CE' }),
    ).resolves.toMatchObject({
      snapshotId: 'snapshot-1',
      options: [{ strike: 22000, type: 'CE', ltp: 120.5, bid: 119, ask: 121 }],
    });
    expect(findOne).toHaveBeenCalledWith({ userId: 'user-1', symbol: 'NIFTY' });
  });

  it('scopes snapshot queries to the requesting user', async () => {
    const findOne = jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }),
    });
    (snapshotModel as unknown as { findOne: jest.Mock }).findOne = findOne;

    await expect(service.latestSnapshot('other-user', 'NIFTY')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(findOne).toHaveBeenCalledWith({ userId: 'other-user', symbol: 'NIFTY' });
  });
});
