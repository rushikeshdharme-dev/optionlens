import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const createdAt = new Date('2026-01-01T00:00:00.000Z');
  const prisma = {
    user: { create: jest.fn(), findUnique: jest.fn() },
  } as unknown as PrismaService;
  const jwt = { sign: jest.fn().mockReturnValue('signed-token') } as unknown as JwtService;
  const service = new AuthService(prisma, jwt);

  beforeEach(() => jest.clearAllMocks());

  it('hashes passwords and omits the hash from signup responses', async () => {
    prisma.user.create = jest.fn().mockImplementation(async ({ data }) => ({
      id: 'user-1',
      email: data.email,
      passwordHash: data.passwordHash,
      createdAt,
    }));

    const result = await service.signup({ email: 'user@example.com', password: 'password123' });

    const createCall = (prisma.user.create as jest.Mock).mock.calls[0]![0];
    expect(await bcrypt.compare('password123', createCall.data.passwordHash)).toBe(true);
    expect(result).toEqual({
      accessToken: 'signed-token',
      user: { id: 'user-1', email: 'user@example.com', createdAt },
    });
    expect(JSON.stringify(result)).not.toContain('passwordHash');
  });

  it('logs in with valid credentials', async () => {
    const passwordHash = await bcrypt.hash('password123', 4);
    prisma.user.findUnique = jest.fn().mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      passwordHash,
      createdAt,
    });

    await expect(service.login({ email: 'user@example.com', password: 'password123' })).resolves.toMatchObject({
      accessToken: 'signed-token',
      user: { email: 'user@example.com' },
    });
  });

  it('rejects invalid credentials without revealing whether the user exists', async () => {
    prisma.user.findUnique = jest.fn().mockResolvedValue(null);

    await expect(service.login({ email: 'missing@example.com', password: 'password123' })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('reports duplicate emails as a conflict', async () => {
    prisma.user.create = jest.fn().mockRejectedValue({ code: 'P2002' });

    await expect(service.signup({ email: 'user@example.com', password: 'password123' })).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
