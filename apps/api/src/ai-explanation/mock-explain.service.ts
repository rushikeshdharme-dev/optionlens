import { Injectable } from '@nestjs/common';
import { ExplainService } from './explain-service.interface';

@Injectable()
export class MockExplainService implements ExplainService {
  async explain(analysis: Record<string, unknown>): Promise<string> {
    const legCount = Array.isArray(analysis.legs) ? analysis.legs.length : 0;
    const maximumLoss = String(analysis.maximumLoss ?? 'unavailable');
    const maximumProfit = String(analysis.maximumProfit ?? 'unavailable');
    const breakevens = Array.isArray(analysis.breakevens) ? analysis.breakevens.join(', ') : 'unavailable';
    const greeks = analysis.netGreeks as Record<string, unknown> | undefined;

    return `Educational summary based only on the saved analysis: this strategy has ${legCount} option leg(s). Its stated maximum profit is ${maximumProfit}, and its worst-case loss is ${maximumLoss}; breakeven point(s) are ${breakevens}. BUY legs gain from their relevant option value rising, while SELL legs have the opposite exposure. The model reports daily theta of ${String(greeks?.theta ?? 'unavailable')} and vega of ${String(greeks?.vega ?? 'unavailable')}, which describe sensitivity to time and implied volatility. These are model outputs only, not investment advice.`;
  }
}
