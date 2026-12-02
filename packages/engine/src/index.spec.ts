import {
  blackScholes,
  calculateD1,
  calculateD2,
  DEFAULT_RISK_FREE_RATE,
  impliedVolatility,
  analyzeExpiryPayoff,
  analyzeStrategyToday,
  calculateExpiryPayoff,
  normalCdf,
  normalPdf,
  timeToExpiryFromSnapshot,
} from './index';

const baseInput = {
  spot: 100,
  strike: 100,
  timeToExpiry: 1,
  riskFreeRate: 0.05,
  volatility: 0.2,
};

describe('Black-Scholes', () => {
  it('defaults the configurable risk-free rate to 6.5%', () => {
    const withoutRate = {
      spot: baseInput.spot,
      strike: baseInput.strike,
      timeToExpiry: baseInput.timeToExpiry,
      volatility: baseInput.volatility,
    };
    const withDefault = blackScholes({ ...withoutRate, type: 'call' });
    const withExplicitDefault = blackScholes({
      ...withoutRate,
      type: 'call',
      riskFreeRate: DEFAULT_RISK_FREE_RATE,
    });

    expect(withDefault.price).toBeCloseTo(withExplicitDefault.price, 12);
  });

  it('calculates standard normal helpers and d1/d2', () => {
    expect(normalPdf(0)).toBeCloseTo(0.39894228, 7);
    expect(normalCdf(0)).toBeCloseTo(0.5, 7);
    expect(calculateD1(baseInput)).toBeCloseTo(0.35, 7);
    expect(calculateD2(baseInput)).toBeCloseTo(0.15, 7);
  });

  it('prices a known European call and its Greeks', () => {
    const result = blackScholes({ ...baseInput, type: 'call' });
    expect(result.price).toBeCloseTo(10.4506, 4);
    expect(result.greeks.delta).toBeCloseTo(0.6368, 4);
    expect(result.greeks.gamma).toBeCloseTo(0.01876, 5);
    expect(result.greeks.theta).toBeCloseTo(-0.01757, 5);
    expect(result.greeks.vega).toBeCloseTo(0.37524, 5);
  });

  it('prices a known European put', () => {
    const result = blackScholes({ ...baseInput, type: 'put' });
    expect(result.price).toBeCloseTo(5.5735, 4);
    expect(result.greeks.delta).toBeCloseTo(-0.3632, 4);
    expect(result.greeks.theta).toBeCloseTo(-0.00454, 5);
  });

  it('satisfies put-call parity', () => {
    const call = blackScholes({ ...baseInput, type: 'call' }).price;
    const put = blackScholes({ ...baseInput, type: 'put' }).price;
    const presentValueOfStrike =
      baseInput.strike * Math.exp(-baseInput.riskFreeRate * baseInput.timeToExpiry);
    expect(call - put).toBeCloseTo(baseInput.spot - presentValueOfStrike, 6);
  });

  it('rejects invalid inputs', () => {
    expect(() => blackScholes({ ...baseInput, type: 'call', volatility: 0 })).toThrow(RangeError);
    expect(() => blackScholes({ ...baseInput, type: 'call', spot: Number.NaN })).toThrow(
      RangeError,
    );
    expect(() => blackScholes({ ...baseInput, type: 'invalid' as 'call' })).toThrow(RangeError);
  });
});

describe('strategy analytics', () => {
  const snapshotTime = '2026-01-01T04:00:00.000Z'; // 9:30 AM IST
  const expiryDate = '2026-01-01';
  const timeToExpiry = timeToExpiryFromSnapshot(snapshotTime, expiryDate);
  const spot = 100;
  const rate = 0.05;
  const volatility = 0.2;
  const callLtp = blackScholes({
    type: 'call',
    spot,
    strike: 100,
    timeToExpiry,
    riskFreeRate: rate,
    volatility,
  }).price;

  it('applies BUY/SELL signs and lots multiplied by lot size to strategy Greeks', () => {
    const result = analyzeStrategyToday({
      spot,
      riskFreeRate: rate,
      snapshotTime,
      expiryDate,
      spotPrices: [spot],
      legs: [
        {
          side: 'BUY',
          type: 'CE',
          strike: 100,
          premium: callLtp,
          ltp: callLtp,
          lots: 2,
          lotSize: 25,
        },
        {
          side: 'SELL',
          type: 'CE',
          strike: 100,
          premium: callLtp,
          ltp: callLtp,
          lots: 1,
          lotSize: 25,
        },
      ],
    });
    const oneLegGreeks = result.legs[0]!.greeks!;

    expect(result.greeks.delta).toBeCloseTo(oneLegGreeks.delta * 25, 5);
    expect(result.greeks.gamma).toBeCloseTo(oneLegGreeks.gamma * 25, 5);
    expect(result.greeks.theta).toBeCloseTo(oneLegGreeks.theta * 25, 5);
    expect(result.greeks.vega).toBeCloseTo(oneLegGreeks.vega * 25, 5);
  });

  it('calculates time to the 3:30 PM IST expiry and rejects expired snapshots', () => {
    expect(timeToExpiry).toBeCloseTo(6 / (365 * 24), 12);
    expect(() => timeToExpiryFromSnapshot('2026-01-01T10:00:00.000Z', expiryDate)).toThrow(
      RangeError,
    );
  });

  it('generates a theoretical P&L curve from each leg IV', () => {
    const result = analyzeStrategyToday({
      spot,
      riskFreeRate: rate,
      snapshotTime,
      expiryDate,
      spotPrices: [90, 100, 110],
      legs: [
        {
          side: 'BUY',
          type: 'CE',
          strike: 100,
          premium: callLtp,
          ltp: callLtp,
          lots: 1,
          lotSize: 1,
        },
      ],
    });

    expect(result.legs[0]!.iv.success).toBe(true);
    expect(result.theoreticalPnl[1]!.pnl).toBeCloseTo(0, 7);
    expect(result.theoreticalPnl[0]!.pnl).toBeLessThan(0);
    expect(result.theoreticalPnl[2]!.pnl).toBeGreaterThan(0);
  });

  it('continues analysis when an individual leg has no valid IV', () => {
    const result = analyzeStrategyToday({
      spot,
      riskFreeRate: rate,
      snapshotTime,
      expiryDate,
      spotPrices: [spot],
      legs: [
        {
          side: 'BUY',
          type: 'CE',
          strike: 100,
          premium: callLtp,
          ltp: callLtp,
          lots: 1,
          lotSize: 1,
        },
        { side: 'BUY', type: 'CE', strike: 100, premium: 1, ltp: 200, lots: 1, lotSize: 1 },
      ],
    });

    expect(result.legs[0]!.greeks).not.toBeNull();
    expect(result.legs[1]!).toMatchObject({
      greeks: null,
      iv: { success: false, reason: 'PRICE_OUT_OF_BOUNDS' },
    });
    expect(result.theoreticalPnl).toHaveLength(1);
  });
});

describe('expiry payoff analysis', () => {
  it('calculates a bull call spread with exact breakeven and bounded risk', () => {
    const legs = [
      { side: 'BUY' as const, type: 'CE' as const, strike: 100, premium: 5, lots: 1, lotSize: 1 },
      { side: 'SELL' as const, type: 'CE' as const, strike: 110, premium: 2, lots: 1, lotSize: 1 },
    ];
    const result = analyzeExpiryPayoff(legs, [90, 103, 110, 120]);

    expect(result.payoffs.map((point) => point.pnl)).toEqual([-3, 0, 7, 7]);
    expect(result.breakevens).toEqual([103]);
    expect(result.maximumProfit).toBe(7);
    expect(result.maximumLoss).toBe(-3);
  });

  it('calculates both iron condor breakevens and bounded max profit/loss', () => {
    const legs = [
      { side: 'BUY' as const, type: 'PE' as const, strike: 90, premium: 0.5, lots: 1, lotSize: 1 },
      { side: 'SELL' as const, type: 'PE' as const, strike: 95, premium: 2, lots: 1, lotSize: 1 },
      { side: 'SELL' as const, type: 'CE' as const, strike: 105, premium: 2, lots: 1, lotSize: 1 },
      { side: 'BUY' as const, type: 'CE' as const, strike: 110, premium: 0.5, lots: 1, lotSize: 1 },
    ];
    const result = analyzeExpiryPayoff(legs, [90, 95, 100, 105, 110]);

    expect(result.payoffs.map((point) => point.pnl)).toEqual([-2, 3, 3, 3, -2]);
    expect(result.breakevens).toEqual([92, 108]);
    expect(result.maximumProfit).toBe(3);
    expect(result.maximumLoss).toBe(-2);
  });

  it('reports the unlimited loss of a short straddle', () => {
    const legs = [
      { side: 'SELL' as const, type: 'CE' as const, strike: 100, premium: 5, lots: 1, lotSize: 1 },
      { side: 'SELL' as const, type: 'PE' as const, strike: 100, premium: 5, lots: 1, lotSize: 1 },
    ];
    const result = analyzeExpiryPayoff(legs);

    expect(calculateExpiryPayoff(legs, 80)).toBe(-10);
    expect(calculateExpiryPayoff(legs, 100)).toBe(10);
    expect(result.breakevens).toEqual([90, 110]);
    expect(result.maximumProfit).toBe(10);
    expect(result.maximumLoss).toBe('unlimited');
  });

  it('reports unlimited profit for an uncovered long call', () => {
    const legs = [
      { side: 'BUY' as const, type: 'CE' as const, strike: 100, premium: 5, lots: 2, lotSize: 25 },
    ];
    const result = analyzeExpiryPayoff(legs);

    expect(result.breakevens).toEqual([105]);
    expect(result.maximumProfit).toBe('unlimited');
    expect(result.maximumLoss).toBe(-250);
  });
});

describe('implied volatility', () => {
  const knownVolatility = 0.32;

  it('uses the 6.5% default rate consistently when solving IV', () => {
    const withoutRate = {
      spot: baseInput.spot,
      strike: baseInput.strike,
      timeToExpiry: baseInput.timeToExpiry,
      volatility: baseInput.volatility,
    };
    const marketPrice = blackScholes({
      ...withoutRate,
      type: 'call',
      volatility: knownVolatility,
    }).price;
    const result = impliedVolatility({ ...withoutRate, type: 'CE', marketPrice });

    expect(result).toMatchObject({ success: true });
    expect(result.impliedVolatility).toBeCloseTo(knownVolatility, 6);
  });

  it('recovers a known call volatility from a CE market price', () => {
    const marketPrice = blackScholes({
      ...baseInput,
      type: 'call',
      volatility: knownVolatility,
    }).price;
    const result = impliedVolatility({ ...baseInput, type: 'CE', marketPrice });

    expect(result.success).toBe(true);
    expect(result.impliedVolatility).toBeCloseTo(knownVolatility, 6);
  });

  it('recovers a known put volatility from a PE market price', () => {
    const marketPrice = blackScholes({
      ...baseInput,
      type: 'put',
      volatility: knownVolatility,
    }).price;
    const result = impliedVolatility({ ...baseInput, type: 'PE', marketPrice });

    expect(result.success).toBe(true);
    expect(result.impliedVolatility).toBeCloseTo(knownVolatility, 6);
  });

  it('rejects a price below intrinsic value', () => {
    const result = impliedVolatility({
      type: 'CE',
      spot: 120,
      strike: 100,
      timeToExpiry: 1,
      riskFreeRate: 0.05,
      marketPrice: 10,
    });

    expect(result).toMatchObject({
      success: false,
      impliedVolatility: null,
      reason: 'PRICE_OUT_OF_BOUNDS',
    });
  });

  it('reports non-convergence when its iteration limit is exhausted', () => {
    const marketPrice = blackScholes({
      ...baseInput,
      type: 'call',
      volatility: knownVolatility,
    }).price;
    const result = impliedVolatility({
      ...baseInput,
      type: 'call',
      marketPrice,
      tolerance: 1e-14,
      maxIterations: 1,
    });

    expect(result).toMatchObject({
      success: false,
      impliedVolatility: null,
      iterations: 1,
      reason: 'NO_CONVERGENCE',
    });
  });
});
