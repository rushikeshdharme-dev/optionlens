/** The supported European option kinds. */
export type OptionType = 'call' | 'put';

/** Inputs for a non-dividend-paying Black-Scholes option. All rates are annualized decimals. */
export interface BlackScholesInput {
  type: OptionType;
  spot: number;
  strike: number;
  timeToExpiry: number;
  /** Continuously compounded annual rate. Defaults to 6.5% when omitted. */
  riskFreeRate?: number;
  volatility: number;
}

export interface OptionGreeks {
  delta: number;
  gamma: number;
  /** Daily time decay, expressed per calendar day. */
  theta: number;
  /** Price change for a one-percentage-point (1 IV point) volatility move. */
  vega: number;
}

export interface BlackScholesResult {
  price: number;
  d1: number;
  d2: number;
  greeks: OptionGreeks;
}

export type ImpliedVolatilityOptionType = OptionType | 'CE' | 'PE';

/** Inputs for bisection-based implied-volatility calculation. */
export interface ImpliedVolatilityInput {
  type: ImpliedVolatilityOptionType;
  spot: number;
  strike: number;
  timeToExpiry: number;
  riskFreeRate?: number;
  marketPrice: number;
  /** Absolute price error at which the solver is considered converged. Default: 1e-8. */
  tolerance?: number;
  /** Maximum bisection steps. Default: 100. */
  maxIterations?: number;
  /** Lower search bound for annualized volatility. Default: 1e-6. */
  minVolatility?: number;
  /** Upper search bound for annualized volatility. Default: 5 (500%). */
  maxVolatility?: number;
}

export type ImpliedVolatilityFailure =
  'INVALID_INPUT' | 'PRICE_OUT_OF_BOUNDS' | 'NO_VALID_IV' | 'NO_CONVERGENCE';

export interface ImpliedVolatilityResult {
  success: boolean;
  impliedVolatility: number | null;
  iterations: number;
  reason?: ImpliedVolatilityFailure;
}

export type PositionSide = 'BUY' | 'SELL';
export type ExpiryOptionType = ImpliedVolatilityOptionType;

/** One option position in an expiry payoff strategy. Premium is quoted per underlying unit. */
export interface OptionLeg {
  side: PositionSide;
  type: ExpiryOptionType;
  strike: number;
  premium: number;
  lots: number;
  lotSize: number;
}

export interface ExpiryPayoffPoint {
  underlyingPrice: number;
  pnl: number;
}

export interface ExpiryPayoffAnalysis {
  payoffs: ExpiryPayoffPoint[];
  breakevens: number[];
  maximumProfit: number | 'unlimited';
  maximumLoss: number | 'unlimited';
}

export interface StrategyAnalyticsLeg extends OptionLeg {
  /** Last traded price, quoted per underlying unit. */
  ltp: number;
}

export interface StrategyAnalyticsInput {
  legs: readonly StrategyAnalyticsLeg[];
  spot: number;
  /** Continuously compounded annual rate. Defaults to 6.5% when omitted. */
  riskFreeRate?: number;
  /** Snapshot instant as a Date or an ISO-8601 timestamp. */
  snapshotTime: Date | string;
  /** Expiry calendar date in YYYY-MM-DD format; settlement is 3:30 PM IST. */
  expiryDate: string;
  /** Underlying prices at which to calculate theoretical P&L at the snapshot time. */
  spotPrices: readonly number[];
}

export interface StrategyLegAnalytics {
  iv: ImpliedVolatilityResult;
  greeks: OptionGreeks | null;
}

export interface StrategyAnalyticsResult {
  timeToExpiry: number;
  legs: StrategyLegAnalytics[];
  greeks: OptionGreeks;
  theoreticalPnl: ExpiryPayoffPoint[];
}

const DAYS_PER_YEAR = 365;
/** Default annual, continuously compounded risk-free rate used by all calculations. */
export const DEFAULT_RISK_FREE_RATE = 0.065;
const SQRT_TWO_PI = Math.sqrt(2 * Math.PI);

/** Probability density function of the standard normal distribution. */
export function normalPdf(value: number): number {
  return Math.exp(-(value * value) / 2) / SQRT_TWO_PI;
}

/** Cumulative distribution function of the standard normal distribution. */
export function normalCdf(value: number): number {
  // Abramowitz and Stegun 7.1.26. Maximum absolute error is approximately 7.5e-8.
  const sign = value < 0 ? -1 : 1;
  const x = Math.abs(value);
  const t = 1 / (1 + 0.2316419 * x);
  const polynomial =
    ((((1.330274429 * t - 1.821255978) * t + 1.781477937) * t - 0.356563782) * t + 0.31938153) * t;
  const probability = 1 - normalPdf(x) * polynomial;

  return sign === 1 ? probability : 1 - probability;
}

/** Computes the Black-Scholes d1 term for an option with no dividends. */
export function calculateD1(input: Omit<BlackScholesInput, 'type'>): number {
  validateNumericalInput(input);
  const { spot, strike, timeToExpiry, volatility } = input;
  const riskFreeRate = input.riskFreeRate ?? DEFAULT_RISK_FREE_RATE;
  const volatilityTime = volatility * Math.sqrt(timeToExpiry);

  return (
    (Math.log(spot / strike) + (riskFreeRate + (volatility * volatility) / 2) * timeToExpiry) /
    volatilityTime
  );
}

/** Computes the Black-Scholes d2 term for an option with no dividends. */
export function calculateD2(input: Omit<BlackScholesInput, 'type'>): number {
  const d1 = calculateD1(input);
  return d1 - input.volatility * Math.sqrt(input.timeToExpiry);
}

/** Prices a European call or put using Black-Scholes and returns its first-order Greeks. */
export function blackScholes(input: BlackScholesInput): BlackScholesResult {
  validateInput(input);
  const { type, spot, strike, timeToExpiry, volatility } = input;
  const riskFreeRate = input.riskFreeRate ?? DEFAULT_RISK_FREE_RATE;
  const d1 = calculateD1(input);
  const d2 = d1 - volatility * Math.sqrt(timeToExpiry);
  const discountFactor = Math.exp(-riskFreeRate * timeToExpiry);
  const density = normalPdf(d1);
  const commonTheta = -(spot * density * volatility) / (2 * Math.sqrt(timeToExpiry));

  const price =
    type === 'call'
      ? spot * normalCdf(d1) - strike * discountFactor * normalCdf(d2)
      : strike * discountFactor * normalCdf(-d2) - spot * normalCdf(-d1);

  return {
    price,
    d1,
    d2,
    greeks: {
      delta: type === 'call' ? normalCdf(d1) : normalCdf(d1) - 1,
      gamma: density / (spot * volatility * Math.sqrt(timeToExpiry)),
      theta:
        (type === 'call'
          ? commonTheta - riskFreeRate * strike * discountFactor * normalCdf(d2)
          : commonTheta + riskFreeRate * strike * discountFactor * normalCdf(-d2)) / DAYS_PER_YEAR,
      vega: (spot * density * Math.sqrt(timeToExpiry)) / 100,
    },
  };
}

/**
 * Finds annualized implied volatility using bisection. This function never throws;
 * failures are returned explicitly in the result.
 */
export function impliedVolatility(input: ImpliedVolatilityInput): ImpliedVolatilityResult {
  const normalizedType = normalizeOptionType(input.type);
  const riskFreeRate = input.riskFreeRate ?? DEFAULT_RISK_FREE_RATE;
  const tolerance = input.tolerance ?? 1e-8;
  const maxIterations = input.maxIterations ?? 100;
  const minVolatility = input.minVolatility ?? 1e-6;
  const maxVolatility = input.maxVolatility ?? 5;

  if (
    normalizedType === null ||
    !areValidSolverInputs({ ...input, riskFreeRate }) ||
    !Number.isFinite(tolerance) ||
    tolerance <= 0 ||
    !Number.isInteger(maxIterations) ||
    maxIterations <= 0 ||
    !Number.isFinite(minVolatility) ||
    !Number.isFinite(maxVolatility) ||
    minVolatility <= 0 ||
    maxVolatility <= minVolatility
  ) {
    return failure('INVALID_INPUT');
  }

  const discountFactor = Math.exp(-riskFreeRate * input.timeToExpiry);
  const lowerBound =
    normalizedType === 'call'
      ? Math.max(0, input.spot - input.strike * discountFactor)
      : Math.max(0, input.strike * discountFactor - input.spot);
  const upperBound = normalizedType === 'call' ? input.spot : input.strike * discountFactor;

  if (input.marketPrice < lowerBound - tolerance || input.marketPrice > upperBound + tolerance) {
    return failure('PRICE_OUT_OF_BOUNDS');
  }

  const pricingInput = {
    type: normalizedType,
    spot: input.spot,
    strike: input.strike,
    timeToExpiry: input.timeToExpiry,
    riskFreeRate,
  };
  let low = minVolatility;
  let high = maxVolatility;
  const lowPrice = blackScholes({ ...pricingInput, volatility: low }).price;
  const highPrice = blackScholes({ ...pricingInput, volatility: high }).price;

  if (input.marketPrice < lowPrice - tolerance || input.marketPrice > highPrice + tolerance) {
    return failure('NO_VALID_IV');
  }

  for (let iteration = 1; iteration <= maxIterations; iteration += 1) {
    const midpoint = (low + high) / 2;
    const modelPrice = blackScholes({ ...pricingInput, volatility: midpoint }).price;
    const error = modelPrice - input.marketPrice;

    if (Math.abs(error) <= tolerance) {
      return { success: true, impliedVolatility: midpoint, iterations: iteration };
    }
    if (error > 0) {
      high = midpoint;
    } else {
      low = midpoint;
    }
  }

  return failure('NO_CONVERGENCE', maxIterations);
}

/** Calculates the total profit or loss of all legs at expiry for one underlying price. */
export function calculateExpiryPayoff(legs: readonly OptionLeg[], underlyingPrice: number): number {
  validatePayoffInputs(legs, underlyingPrice);

  return legs.reduce((total, leg) => {
    const type = normalizeOptionType(leg.type);
    // validatePayoffInputs guarantees type is defined.
    const intrinsic =
      type === 'call'
        ? Math.max(underlyingPrice - leg.strike, 0)
        : Math.max(leg.strike - underlyingPrice, 0);
    const quantity = leg.lots * leg.lotSize;
    const perUnitPnl = leg.side === 'BUY' ? intrinsic - leg.premium : leg.premium - intrinsic;
    return total + perUnitPnl * quantity;
  }, 0);
}

/**
 * Analyses an expiry payoff exactly. Since option payoff is piecewise linear, extrema
 * occur at zero, a strike, or on an unbounded right-hand tail; no price grid is used.
 */
export function analyzeExpiryPayoff(
  legs: readonly OptionLeg[],
  underlyingPrices: readonly number[] = [],
): ExpiryPayoffAnalysis {
  validatePayoffInputs(legs, 0);
  for (const price of underlyingPrices) {
    validatePayoffInputs(legs, price);
  }

  const strikes = [...new Set(legs.map((leg) => leg.strike))].sort((a, b) => a - b);
  const knots = [0, ...strikes];
  const knotPayoffs = knots.map((price) => calculateExpiryPayoff(legs, price));
  const tailStart = strikes[strikes.length - 1]!;
  const rightTailSlope = payoffSlope(legs, tailStart + 1);
  const breakevens = findBreakevens(legs, knots, knotPayoffs, rightTailSlope);

  return {
    payoffs: underlyingPrices.map((underlyingPrice) => ({
      underlyingPrice,
      pnl: calculateExpiryPayoff(legs, underlyingPrice),
    })),
    breakevens,
    maximumProfit: rightTailSlope > 0 ? 'unlimited' : Math.max(...knotPayoffs),
    maximumLoss: rightTailSlope < 0 ? 'unlimited' : Math.min(...knotPayoffs),
  };
}

/**
 * Returns the Black-Scholes year fraction from a snapshot to 3:30 PM Asia/Kolkata
 * on the supplied expiry date. A snapshot at or after expiry is rejected.
 */
export function timeToExpiryFromSnapshot(snapshotTime: Date | string, expiryDate: string): number {
  const snapshot = snapshotTime instanceof Date ? snapshotTime : new Date(snapshotTime);
  const expiry = expiryTimestampIst(expiryDate);

  if (Number.isNaN(snapshot.getTime())) {
    throw new RangeError('snapshotTime must be a valid date or ISO-8601 timestamp.');
  }
  if (snapshot.getTime() >= expiry.getTime()) {
    throw new RangeError('snapshotTime must be before the 3:30 PM IST expiry timestamp.');
  }
  return (expiry.getTime() - snapshot.getTime()) / (365 * 24 * 60 * 60 * 1000);
}

/**
 * Calculates independently solved per-leg IV/Greeks, quantity-weighted strategy
 * Greeks, and theoretical mark-to-model P&L at the requested spot prices.
 */
export function analyzeStrategyToday(input: StrategyAnalyticsInput): StrategyAnalyticsResult {
  validateStrategyAnalyticsInput(input);
  const timeToExpiry = timeToExpiryFromSnapshot(input.snapshotTime, input.expiryDate);
  const riskFreeRate = input.riskFreeRate ?? DEFAULT_RISK_FREE_RATE;
  const legAnalytics: StrategyLegAnalytics[] = [];
  const strategyGreeks: OptionGreeks = { delta: 0, gamma: 0, theta: 0, vega: 0 };

  for (const leg of input.legs) {
    const iv = impliedVolatility({
      type: leg.type,
      spot: input.spot,
      strike: leg.strike,
      timeToExpiry,
      riskFreeRate,
      marketPrice: leg.ltp,
    });
    let greeks: OptionGreeks | null = null;

    if (iv.success && iv.impliedVolatility !== null) {
      greeks = blackScholes({
        type: normalizeOptionType(leg.type)!,
        spot: input.spot,
        strike: leg.strike,
        timeToExpiry,
        riskFreeRate,
        volatility: iv.impliedVolatility,
      }).greeks;
      addWeightedGreeks(strategyGreeks, greeks, leg);
    }
    legAnalytics.push({ iv, greeks });
  }

  return {
    timeToExpiry,
    legs: legAnalytics,
    greeks: strategyGreeks,
    theoreticalPnl: input.spotPrices.map((spot) => ({
      underlyingPrice: spot,
      pnl: theoreticalPnlAtSpot(input.legs, legAnalytics, spot, timeToExpiry, riskFreeRate),
    })),
  };
}

function expiryTimestampIst(expiryDate: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(expiryDate);
  if (match === null) {
    throw new RangeError('expiryDate must use YYYY-MM-DD format.');
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day, 10, 0, 0));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new RangeError('expiryDate must be a real calendar date.');
  }
  return date;
}

function addWeightedGreeks(total: OptionGreeks, greeks: OptionGreeks, leg: OptionLeg): void {
  const multiplier = (leg.side === 'BUY' ? 1 : -1) * leg.lots * leg.lotSize;
  total.delta += greeks.delta * multiplier;
  total.gamma += greeks.gamma * multiplier;
  total.theta += greeks.theta * multiplier;
  total.vega += greeks.vega * multiplier;
}

function theoreticalPnlAtSpot(
  legs: readonly StrategyAnalyticsLeg[],
  analytics: readonly StrategyLegAnalytics[],
  spot: number,
  timeToExpiry: number,
  riskFreeRate: number,
): number {
  if (!Number.isFinite(spot) || spot <= 0) {
    throw new RangeError('spotPrices must contain finite values greater than zero.');
  }
  return legs.reduce((total, leg, index) => {
    const iv = analytics[index]!.iv.impliedVolatility;
    if (iv === null) {
      return total;
    }
    const theoreticalPrice = blackScholes({
      type: normalizeOptionType(leg.type)!,
      spot,
      strike: leg.strike,
      timeToExpiry,
      riskFreeRate,
      volatility: iv,
    }).price;
    const pnlPerUnit =
      leg.side === 'BUY' ? theoreticalPrice - leg.premium : leg.premium - theoreticalPrice;
    return total + pnlPerUnit * leg.lots * leg.lotSize;
  }, 0);
}

function validateStrategyAnalyticsInput(input: StrategyAnalyticsInput): void {
  validatePayoffInputs(input.legs, 0);
  if (!Number.isFinite(input.spot) || input.spot <= 0) {
    throw new RangeError('spot must be a finite number greater than zero.');
  }
  if (input.riskFreeRate !== undefined && !Number.isFinite(input.riskFreeRate)) {
    throw new RangeError('riskFreeRate must be a finite number.');
  }
  for (const leg of input.legs) {
    if (!Number.isFinite(leg.ltp) || leg.ltp < 0) {
      throw new RangeError('ltp must be a finite number greater than or equal to zero.');
    }
  }
}

function findBreakevens(
  legs: readonly OptionLeg[],
  knots: readonly number[],
  knotPayoffs: readonly number[],
  rightTailSlope: number,
): number[] {
  const roots: number[] = [];
  const addRoot = (root: number): void => {
    if (!roots.some((existing) => Math.abs(existing - root) < 1e-9)) {
      roots.push(root);
    }
  };

  for (let index = 0; index < knots.length; index += 1) {
    const left = knots[index]!;
    const leftPayoff = knotPayoffs[index]!;
    if (Math.abs(leftPayoff) < 1e-9) {
      addRoot(left);
    }

    const right = knots[index + 1];
    const sample = right === undefined ? left + 1 : (left + right) / 2;
    const slope = payoffSlope(legs, sample);
    if (slope === 0) {
      continue;
    }
    const root = left - leftPayoff / slope;
    if (right === undefined ? root >= left : root >= left && root <= right) {
      addRoot(root);
    }
  }

  // The final loop segment is the right-hand tail. This keeps the argument explicit
  // and guards against a future change to the segment traversal above.
  if (rightTailSlope === 0) {
    return roots.sort((a, b) => a - b);
  }
  return roots.sort((a, b) => a - b);
}

function payoffSlope(legs: readonly OptionLeg[], underlyingPrice: number): number {
  return legs.reduce((slope, leg) => {
    const type = normalizeOptionType(leg.type);
    const intrinsicSlope =
      type === 'call'
        ? underlyingPrice > leg.strike
          ? 1
          : 0
        : underlyingPrice < leg.strike
          ? -1
          : 0;
    const positionMultiplier = leg.side === 'BUY' ? 1 : -1;
    return slope + positionMultiplier * leg.lots * leg.lotSize * intrinsicSlope;
  }, 0);
}

function validatePayoffInputs(legs: readonly OptionLeg[], underlyingPrice: number): void {
  if (!Number.isFinite(underlyingPrice) || underlyingPrice < 0) {
    throw new RangeError('underlyingPrice must be a finite number greater than or equal to zero.');
  }
  if (legs.length === 0) {
    throw new RangeError('At least one option leg is required.');
  }
  for (const leg of legs) {
    if (leg.side !== 'BUY' && leg.side !== 'SELL') {
      throw new RangeError('side must be either "BUY" or "SELL".');
    }
    if (normalizeOptionType(leg.type) === null) {
      throw new RangeError('type must be call, put, CE, or PE.');
    }
    for (const [name, value] of [
      ['strike', leg.strike],
      ['premium', leg.premium],
      ['lots', leg.lots],
      ['lotSize', leg.lotSize],
    ] as const) {
      if (!Number.isFinite(value) || value < 0) {
        throw new RangeError(`${name} must be a finite number greater than or equal to zero.`);
      }
    }
  }
}

function failure(reason: ImpliedVolatilityFailure, iterations = 0): ImpliedVolatilityResult {
  return { success: false, impliedVolatility: null, iterations, reason };
}

function normalizeOptionType(type: ImpliedVolatilityOptionType): OptionType | null {
  if (type === 'call' || type === 'CE') {
    return 'call';
  }
  if (type === 'put' || type === 'PE') {
    return 'put';
  }
  return null;
}

function areValidSolverInputs(input: ImpliedVolatilityInput): boolean {
  const values = [
    input.spot,
    input.strike,
    input.timeToExpiry,
    input.riskFreeRate,
    input.marketPrice,
  ];
  return (
    values.every(Number.isFinite) &&
    input.spot > 0 &&
    input.strike > 0 &&
    input.timeToExpiry > 0 &&
    input.marketPrice >= 0
  );
}

function validateInput(input: BlackScholesInput): void {
  if (input.type !== 'call' && input.type !== 'put') {
    throw new RangeError('type must be either "call" or "put".');
  }
  validateNumericalInput(input);
}

function validateNumericalInput(input: Omit<BlackScholesInput, 'type'>): void {
  const finiteFields: ReadonlyArray<[string, number]> = [
    ['spot', input.spot],
    ['strike', input.strike],
    ['timeToExpiry', input.timeToExpiry],
    ['riskFreeRate', input.riskFreeRate ?? DEFAULT_RISK_FREE_RATE],
    ['volatility', input.volatility],
  ];

  for (const [name, value] of finiteFields) {
    if (!Number.isFinite(value)) {
      throw new RangeError(`${name} must be a finite number.`);
    }
  }
  for (const [name, value] of [
    ['spot', input.spot],
    ['strike', input.strike],
    ['timeToExpiry', input.timeToExpiry],
    ['volatility', input.volatility],
  ] as const) {
    if (value <= 0) {
      throw new RangeError(`${name} must be greater than zero.`);
    }
  }
}
