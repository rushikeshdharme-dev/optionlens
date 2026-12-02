import { IsDateString, IsIn, IsOptional, IsString } from 'class-validator';

export class ListSnapshotsDto {
  @IsOptional()
  @IsString()
  symbol?: string;
}

export class OptionQuotesDto {
  @IsString()
  symbol!: string;

  @IsOptional()
  @IsDateString()
  expiry?: string;

  @IsOptional()
  @IsIn(['CE', 'PE'])
  type?: 'CE' | 'PE';
}
