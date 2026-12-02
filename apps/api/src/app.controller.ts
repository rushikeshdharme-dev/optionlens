import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get('health')
  health(): Promise<{ status: string; databases: { postgres: string; mongo: string } }> {
    return this.appService.health();
  }
}
