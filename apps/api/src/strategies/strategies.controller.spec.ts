import { ExplainService } from '../ai-explanation/explain-service.interface';
import { StrategiesController } from './strategies.controller';
import { StrategiesService } from './strategies.service';

describe('StrategiesController explanation endpoint', () => {
  it('uses saved strategy analysis and returns only the explanation text', async () => {
    const analysis = {
      legs: [],
      netGreeks: { delta: 0, gamma: 0, theta: 0, vega: 0 },
      breakevens: [100],
      maximumProfit: 10,
      maximumLoss: -5,
      expiryPayoff: [],
      todayTheoreticalPnl: [],
    };
    const strategies = { analysis: jest.fn().mockResolvedValue(analysis) } as unknown as StrategiesService;
    const explainService = { explain: jest.fn().mockResolvedValue('Educational explanation.') } as ExplainService;
    const controller = new StrategiesController(strategies, explainService);

    await expect(controller.explain({ sub: 'user-1', email: 'user@example.com' }, 'strategy-1')).resolves.toEqual({
      explanation: 'Educational explanation.',
    });
    expect(strategies.analysis).toHaveBeenCalledWith('user-1', 'strategy-1');
    expect(explainService.explain).toHaveBeenCalledWith(analysis);
  });
});
