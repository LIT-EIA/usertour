import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { LockState } from '@prisma/client';
import { PrismaService } from 'nestjs-prisma';

import { MailSendError } from '@/common/errors';
import { MailService } from '@/common/mail/mail.service';

import { AccountLockService } from './account-lock.service';

import type { TestingModule } from '@nestjs/testing';

describe('AccountLockService MFA code email', () => {
  let service: AccountLockService;
  const send = jest.fn();
  const tx = {
    user: { updateMany: jest.fn() },
    code: { deleteMany: jest.fn() },
    mfaTrustedDevice: { deleteMany: jest.fn() },
  };
  const prisma = {
    user: { findUnique: jest.fn() },
    userOnProject: { findFirst: jest.fn() },
    $transaction: jest.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  const config: Record<string, unknown> = {
    'auth.mfa.enabled': true,
    'auth.mfa.codeSecret': 'test-secret',
  };

  const lockedUser = (firstName: string | null) => ({
    id: 'u1',
    email: 'ann@x.io',
    firstName,
    lastName: 'Smith',
    lockState: LockState.NONE,
    lockedAt: null,
    failedLoginCount: 0,
    passwordResetCount: 0,
    failedMfaCount: 0,
    mfaCodeSentCount: 0,
    mfaCodeHash: null,
    mfaCodeExpiresAt: null,
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.useFakeTimers({ now: new Date('2026-12-07T18:00:00Z') });
    prisma.user.findUnique.mockResolvedValue(lockedUser('Ann'));
    prisma.userOnProject.findFirst.mockResolvedValue({ projectId: 'p1' });
    tx.user.updateMany.mockResolvedValue({ count: 1 });
    send.mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AccountLockService,
        { provide: PrismaService, useValue: prisma },
        { provide: MailService, useValue: { send } },
        { provide: ConfigService, useValue: { get: (key: string) => config[key] } },
      ],
    }).compile();
    service = module.get(AccountLockService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('emails the stored code with the first name and both date formats', async () => {
    const applied = await service.apply('u1', { type: 'PASSWORD_OK', mfaEnabled: true });

    expect(applied?.outcome).toBe('ISSUE_MFA_CODE');
    expect(send).toHaveBeenCalledTimes(1);
    const { to, template, personalisation } = send.mock.calls[0][0];
    expect(to).toBe('ann@x.io');
    expect(template).toBe('mfaCode');
    expect(personalisation).toEqual({
      firstName: 'Ann',
      dateFR: '7 décembre 2026',
      dateEN: 'December 7, 2026',
      verificationCode: expect.stringMatching(/^\d{6}$/),
      resetPasswordUrl: '/project/p1/settings/account',
    });
    // Never the last name.
    expect(JSON.stringify(personalisation)).not.toContain('Smith');

    // The emailed code is the one stored (as an HMAC).
    const { mfaCodeHash } = tx.user.updateMany.mock.calls[0][0].data;
    expect(service.mfaCodeMatches(mfaCodeHash, personalisation.verificationCode)).toBe(true);
  });

  it('sends an empty first name when the user has none', async () => {
    prisma.user.findUnique.mockResolvedValue(lockedUser(null));

    await service.apply('u1', { type: 'MFA_RESEND' });

    expect(send.mock.calls[0][0].personalisation.firstName).toBe('');
  });

  it('sends nothing when no code is issued', async () => {
    const applied = await service.apply('u1', { type: 'PASSWORD_OK', mfaEnabled: false });

    expect(applied?.outcome).toBe('ALLOWED');
    expect(send).not.toHaveBeenCalled();
  });

  it('propagates a send failure', async () => {
    send.mockRejectedValue(new MailSendError());

    await expect(
      service.apply('u1', { type: 'PASSWORD_OK', mfaEnabled: true }),
    ).rejects.toBeInstanceOf(MailSendError);
  });
});
