import { Transform } from 'class-transformer';
import { IsDateString, IsInt, IsNumber, IsPositive } from 'class-validator';

export class UploadOptionChainDto {
  @Transform(({ value }: { value: string }) => Number(value))
  @IsNumber()
  @IsPositive()
  spotPrice!: number;

  @Transform(({ value }: { value: string }) => Number(value))
  @IsInt()
  @IsPositive()
  lotSize!: number;

  @IsDateString()
  snapshotTime!: string;
}
