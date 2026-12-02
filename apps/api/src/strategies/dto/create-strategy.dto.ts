import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsMongoId,
  IsOptional,
  IsPositive,
  IsString,
  ValidateNested,
} from 'class-validator';

export enum StrategyPresetDto {
  BullCallSpread = 'BULL_CALL_SPREAD',
  LongStraddle = 'LONG_STRADDLE',
  IronCondor = 'IRON_CONDOR',
}

export enum PositionSideDto {
  Buy = 'BUY',
  Sell = 'SELL',
}

export enum ContractTypeDto {
  CE = 'CE',
  PE = 'PE',
}

export class CreateStrategyLegDto {
  @IsEnum(PositionSideDto)
  side!: PositionSideDto;

  @IsEnum(ContractTypeDto)
  type!: ContractTypeDto;

  @Type(() => Number)
  @IsPositive()
  strike!: number;

  @Type(() => Number)
  @IsInt()
  @IsPositive()
  lots!: number;
}

export class CreateStrategyDto {
  @IsString()
  name!: string;

  @IsMongoId()
  snapshotId!: string;

  @IsOptional()
  @IsEnum(StrategyPresetDto)
  preset?: StrategyPresetDto;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => CreateStrategyLegDto)
  legs!: CreateStrategyLegDto[];
}
