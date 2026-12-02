import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { JwtPayload } from '../auth/auth.types';
import { UploadOptionChainDto } from './dto/upload-option-chain.dto';
import { ListSnapshotsDto, OptionQuotesDto } from './dto/query-option-chains.dto';
import { OptionChainsService } from './option-chains.service';

interface UploadedCsvFile {
  buffer: Buffer;
}

@UseGuards(JwtAuthGuard)
@Controller('option-chains')
export class OptionChainsController {
  constructor(private readonly optionChainsService: OptionChainsService) {}

  @Post('upload')
  @UseInterceptors(FileInterceptor('file'))
  upload(
    @UploadedFile() file: UploadedCsvFile | undefined,
    @Body() metadata: UploadOptionChainDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<{ id: string; contractCount: number }> {
    if (file === undefined) {
      throw new BadRequestException('A CSV file is required.');
    }
    return this.optionChainsService.upload(file.buffer.toString('utf8'), metadata, user.sub);
  }

  @Get('snapshots')
  listSnapshots(@CurrentUser() user: JwtPayload, @Query() query: ListSnapshotsDto) {
    return this.optionChainsService.listSnapshots(user.sub, query);
  }

  @Get('latest/:symbol')
  latestSnapshot(@CurrentUser() user: JwtPayload, @Param('symbol') symbol: string) {
    return this.optionChainsService.latestSnapshot(user.sub, symbol);
  }

  @Get('options')
  optionQuotes(@CurrentUser() user: JwtPayload, @Query() query: OptionQuotesDto) {
    return this.optionChainsService.optionQuotes(user.sub, query);
  }
}
