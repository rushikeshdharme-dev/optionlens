import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ExplainService } from './explain-service.interface';
import { buildStrategyExplanationPrompt } from './strategy-explanation.prompt';

interface OpenAiResponse {
  output_text?: string;
}

@Injectable()
export class OpenAiExplainService implements ExplainService {
  constructor(private readonly configService: ConfigService) {}

  async explain(analysis: Record<string, unknown>): Promise<string> {
    const apiKey = this.configService.getOrThrow<string>('OPENAI_API_KEY');
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.configService.get<string>('OPENAI_MODEL', 'gpt-4o-mini'),
        input: buildStrategyExplanationPrompt(analysis),
      }),
    });
    if (!response.ok) {
      throw new InternalServerErrorException('The explanation provider could not generate a response.');
    }
    const result = (await response.json()) as OpenAiResponse;
    if (typeof result.output_text !== 'string' || result.output_text.trim() === '') {
      throw new InternalServerErrorException('The explanation provider returned an empty response.');
    }
    return result.output_text.trim();
  }
}
