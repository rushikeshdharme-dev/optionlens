import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { OptionChainsService } from '../option-chains/option-chains.service';
import {
  ContractTypeDto,
  CreateStrategyDto,
  PositionSideDto,
  StrategyPresetDto,
} from './dto/create-strategy.dto';
import { StrategiesService } from './strategies.service';

describe('StrategiesService', () => {
  const prismaMock = {
    strategy: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      deleteMany: jest.fn(),
    },
  };
  const prisma = prismaMock as unknown as PrismaService;
  const optionChainsMock = { selectedContract: jest.fn(), snapshotForUser: jest.fn() };
  const optionChains = optionChainsMock as unknown as OptionChainsService;
  const service = new StrategiesService(prisma, optionChains);
  const dto: CreateStrategyDto = {
    name: 'Bull call',
    snapshotId: '507f1f77bcf86cd799439011',
    preset: StrategyPresetDto.BullCallSpread,
    legs: [
      { side: PositionSideDto.Buy, type: ContractTypeDto.CE, strike: 22000, lots: 1 },
      { side: PositionSideDto.Sell, type: ContractTypeDto.CE, strike: 22100, lots: 1 },
    ],
  };

  beforeEach(() => jest.clearAllMocks());

  it('creates a strategy with prices resolved from the selected snapshot', async () => {
    optionChainsMock.selectedContract
      .mockResolvedValueOnce({ ltp: 120 })
      .mockResolvedValueOnce({ ltp: 70 });
    prismaMock.strategy.create.mockResolvedValue({ id: 'strategy-1', legs: [] });

    await service.create('user-1', dto);

    expect(optionChainsMock.selectedContract).toHaveBeenCalledWith(
      'user-1',
      dto.snapshotId,
      22000,
      'CE',
    );
    expect(prismaMock.strategy.create.mock.calls[0]![0].data.legs.create).toEqual([
      { side: 'BUY', type: 'CE', strike: 22000, lots: 1, entryPrice: 120 },
      { side: 'SELL', type: 'CE', strike: 22100, lots: 1, entryPrice: 70 },
    ]);
  });

  it('rejects legs that do not match their requested preset', async () => {
    await expect(
      service.create('user-1', {
        ...dto,
        legs: [{ side: PositionSideDto.Buy, type: ContractTypeDto.CE, strike: 22000, lots: 1 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(optionChainsMock.selectedContract).not.toHaveBeenCalled();
  });

  it('does not create a strategy when a selected snapshot contract is missing', async () => {
    optionChainsMock.selectedContract.mockRejectedValue(new NotFoundException());

    await expect(service.create('user-1', dto)).rejects.toBeInstanceOf(NotFoundException);
    expect(prismaMock.strategy.create).not.toHaveBeenCalled();
  });

  it('scopes saved strategy access and deletion to the authenticated user', async () => {
    prismaMock.strategy.findFirst.mockResolvedValue(null);
    prismaMock.strategy.deleteMany.mockResolvedValue({ count: 0 });

    await expect(service.findOne('other-user', 'strategy-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.analysis('other-user', 'strategy-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.remove('other-user', 'strategy-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prismaMock.strategy.findFirst).toHaveBeenCalledWith({
      where: { id: 'strategy-1', userId: 'other-user' },
      include: { legs: true },
    });
    expect(prismaMock.strategy.deleteMany).toHaveBeenCalledWith({
      where: { id: 'strategy-1', userId: 'other-user' },
    });
  });

  it('returns engine-derived risk analysis for a saved strategy', async () => {
    prismaMock.strategy.findFirst.mockResolvedValue({
      id: 'strategy-1',
      name: 'Long call',
      preset: null,
      snapshotId: dto.snapshotId,
      legs: [{ side: 'BUY', type: 'CE', strike: 100, lots: 1, entryPrice: 5 }],
    });
    optionChainsMock.snapshotForUser.mockResolvedValue({
      symbol: 'NIFTY',
      expiry: new Date('2027-01-29T00:00:00.000Z'),
      snapshotTime: new Date('2027-01-01T04:00:00.000Z'),
      spotPrice: 100,
      lotSize: 50,
      contracts: [{ strike: 100, type: 'CE', ltp: 5, bid: 4.9, ask: 5.1, oi: 1000 }],
    });

    const result = await service.analysis('user-1', 'strategy-1');

    expect(result.legs[0]!.iv.success).toBe(true);
    expect(result.netGreeks.delta).toBeGreaterThan(0);
    expect(result.breakevens).toEqual([105]);
    expect(result.maximumProfit).toBe('unlimited');
    expect(result.todayTheoreticalPnl).not.toHaveLength(0);
  });

  it('returns analysis when a leg IV cannot be solved', async () => {
    prismaMock.strategy.findFirst.mockResolvedValue({
      id: 'strategy-1',
      name: 'Long call',
      preset: null,
      snapshotId: dto.snapshotId,
      legs: [{ side: 'BUY', type: 'CE', strike: 100, lots: 1, entryPrice: 5 }],
    });
    optionChainsMock.snapshotForUser.mockResolvedValue({
      symbol: 'NIFTY',
      expiry: new Date('2027-01-29T00:00:00.000Z'),
      snapshotTime: new Date('2027-01-01T04:00:00.000Z'),
      spotPrice: 100,
      lotSize: 50,
      contracts: [{ strike: 100, type: 'CE', ltp: 200, bid: 199, ask: 201, oi: 1000 }],
    });

    const result = await service.analysis('user-1', 'strategy-1');

    expect(result.legs[0]!).toMatchObject({ greeks: null, iv: { success: false } });
    expect(result.netGreeks).toEqual({ delta: 0, gamma: 0, theta: 0, vega: 0 });
  });
});
