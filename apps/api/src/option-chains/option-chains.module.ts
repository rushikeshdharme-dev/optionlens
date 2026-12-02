import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { OptionChainsController } from './option-chains.controller';
import { OptionChainsService } from './option-chains.service';
import {
  OptionChainSnapshot,
  OptionChainSnapshotSchema,
} from './schemas/option-chain-snapshot.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: OptionChainSnapshot.name, schema: OptionChainSnapshotSchema },
    ]),
  ],
  controllers: [OptionChainsController],
  providers: [OptionChainsService],
  exports: [OptionChainsService],
})
export class OptionChainsModule {}
