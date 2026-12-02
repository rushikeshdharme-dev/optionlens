import { Module } from '@nestjs/common';
import { AiExplanationModule } from '../ai-explanation/ai-explanation.module';
import { OptionChainsModule } from '../option-chains/option-chains.module';
import { StrategiesController } from './strategies.controller';
import { StrategiesService } from './strategies.service';

@Module({
  imports: [OptionChainsModule, AiExplanationModule],
  controllers: [StrategiesController],
  providers: [StrategiesService],
})
export class StrategiesModule {}
