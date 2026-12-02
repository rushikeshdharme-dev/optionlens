import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { PrismaService } from './prisma/prisma.service';

@Injectable()
export class AppService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectConnection() private readonly mongoConnection: Connection,
  ) {}

  async health(): Promise<{ status: string; databases: { postgres: string; mongo: string } }> {
    try {
      await this.prisma.$queryRawUnsafe('SELECT 1');
      if (this.mongoConnection.db === undefined) {
        throw new Error('MongoDB connection is not ready.');
      }
      await this.mongoConnection.db.admin().ping();
      return { status: 'ok', databases: { postgres: 'ok', mongo: 'ok' } };
    } catch {
      throw new ServiceUnavailableException('Database connectivity check failed.');
    }
  }
}
