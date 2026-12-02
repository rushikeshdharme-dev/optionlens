import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AiExplanationModule } from './ai-explanation/ai-explanation.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { OptionChainsModule } from './option-chains/option-chains.module';
import { PrismaModule } from './prisma/prisma.module';
import { StrategiesModule } from './strategies/strategies.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['apps/api/.env', '.env'] }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        uri: configService.get<string>('MONGODB_URI', 'mongodb://localhost:27017/optionlens'),
      }),
    }),
    PrismaModule,
    AuthModule,
    UsersModule,
    OptionChainsModule,
    StrategiesModule,
    AiExplanationModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
