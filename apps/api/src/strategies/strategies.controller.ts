import { Body, Controller, Delete, Get, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { EXPLAIN_SERVICE, ExplainService } from '../ai-explanation/explain-service.interface';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtPayload } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateStrategyDto } from './dto/create-strategy.dto';
import { StrategiesService } from './strategies.service';

@UseGuards(JwtAuthGuard)
@Controller('strategies')
export class StrategiesController {
  constructor(
    private readonly strategiesService: StrategiesService,
    @Inject(EXPLAIN_SERVICE) private readonly explainService: ExplainService,
  ) {}

  @Post()
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateStrategyDto) {
    return this.strategiesService.create(user.sub, dto);
  }

  @Get()
  list(@CurrentUser() user: JwtPayload) {
    return this.strategiesService.list(user.sub);
  }

  @Get(':id')
  findOne(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.strategiesService.findOne(user.sub, id);
  }

  @Get(':id/analysis')
  analysis(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.strategiesService.analysis(user.sub, id);
  }

  @Post(':id/explain')
  async explain(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    const analysis = await this.strategiesService.analysis(user.sub, id);
    const explanation = await this.explainService.explain({
      legs: analysis.legs,
      netGreeks: analysis.netGreeks,
      breakevens: analysis.breakevens,
      maximumProfit: analysis.maximumProfit,
      maximumLoss: analysis.maximumLoss,
      expiryPayoff: analysis.expiryPayoff,
      todayTheoreticalPnl: analysis.todayTheoreticalPnl,
    });
    return { explanation };
  }

  @Delete(':id')
  remove(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.strategiesService.remove(user.sub, id);
  }
}
