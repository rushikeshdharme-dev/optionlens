import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { EXPLAIN_SERVICE, ExplainService } from './explain-service.interface';
import { MockExplainService } from './mock-explain.service';
import { OpenAiExplainService } from './openai-explain.service';

export function selectExplainService(
  apiKey: string | undefined,
  openAiService: ExplainService,
  mockService: ExplainService,
): ExplainService {
  return apiKey?.trim() === '' || apiKey === undefined ? mockService : openAiService;
}

@Module({
  imports: [ConfigModule],
  providers: [
    MockExplainService,
    OpenAiExplainService,
    {
      provide: EXPLAIN_SERVICE,
      inject: [ConfigService, OpenAiExplainService, MockExplainService],
      useFactory: (configService: ConfigService, openAiService: OpenAiExplainService, mockService: MockExplainService): ExplainService =>
        selectExplainService(configService.get<string>('OPENAI_API_KEY'), openAiService, mockService),
    },
  ],
  exports: [EXPLAIN_SERVICE],
})
export class AiExplanationModule {}
