import { ConfigService } from '@nestjs/config';
import { selectExplainService } from './ai-explanation.module';
import { MockExplainService } from './mock-explain.service';
import { OpenAiExplainService } from './openai-explain.service';
import { buildStrategyExplanationPrompt } from './strategy-explanation.prompt';

describe('strategy explanation providers', () => {
  const analysis = {
    legs: [{ side: 'BUY', type: 'CE', strike: 100, lots: 1 }],
    netGreeks: { delta: 0.5, gamma: 0.01, theta: -0.02, vega: 0.1 },
    breakevens: [105],
    maximumProfit: 'unlimited',
    maximumLoss: -500,
  };

  it('uses the deterministic mock explanation when no API key is configured', async () => {
    const mock = new MockExplainService();
    await expect(mock.explain(analysis)).resolves.toContain('not investment advice');
  });

  it('selects OpenAI only when an API key is available', () => {
    const real = { explain: jest.fn() };
    const mock = { explain: jest.fn() };

    expect(selectExplainService(undefined, real, mock)).toBe(mock);
    expect(selectExplainService('   ', real, mock)).toBe(mock);
    expect(selectExplainService('secret', real, mock)).toBe(real);
  });

  it('builds a data-only prompt with anti-invention and no-advice constraints', () => {
    const prompt = buildStrategyExplanationPrompt(analysis);

    expect(prompt).toContain('Use exclusively the structured analysis data below');
    expect(prompt).toContain('do not give investment advice');
    expect(prompt).toContain('do not invent prices');
    expect(prompt).toContain('"maximumLoss":-500');
  });

  it('maps the OpenAI response output text into an explanation', async () => {
    const config = {
      getOrThrow: jest.fn().mockReturnValue('key'),
      get: jest.fn().mockReturnValue('gpt-4o-mini'),
    } as unknown as ConfigService;
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ output_text: 'Educational explanation.' }),
    } as Response);

    await expect(new OpenAiExplainService(config).explain(analysis)).resolves.toBe(
      'Educational explanation.',
    );
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.openai.com/v1/responses',
      expect.objectContaining({ method: 'POST' }),
    );
    fetchMock.mockRestore();
  });
});
