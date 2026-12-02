import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type OptionChainSnapshotDocument = HydratedDocument<OptionChainSnapshot>;

@Schema({ _id: false })
export class OptionChainContract {
  @Prop({ required: true, min: 0 })
  strike!: number;

  @Prop({ required: true, enum: ['CE', 'PE'] })
  type!: 'CE' | 'PE';

  @Prop({ required: true, min: 0 })
  ltp!: number;

  @Prop({ required: true, min: 0 })
  bid!: number;

  @Prop({ required: true, min: 0 })
  ask!: number;

  @Prop({ required: true, min: 0 })
  oi!: number;
}

export const OptionChainContractSchema = SchemaFactory.createForClass(OptionChainContract);

@Schema({ timestamps: true, collection: 'option_chain_snapshots' })
export class OptionChainSnapshot {
  @Prop({ required: true, index: true })
  userId!: string;

  @Prop({ required: true, index: true })
  symbol!: string;

  @Prop({ required: true, index: true })
  expiry!: Date;

  @Prop({ required: true, min: 0 })
  spotPrice!: number;

  @Prop({ required: true, min: 1 })
  lotSize!: number;

  @Prop({ required: true, index: true })
  snapshotTime!: Date;

  @Prop({ type: [OptionChainContractSchema], required: true })
  contracts!: OptionChainContract[];
}

export const OptionChainSnapshotSchema = SchemaFactory.createForClass(OptionChainSnapshot);
