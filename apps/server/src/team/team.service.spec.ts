import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { PrismaService } from 'nestjs-prisma';

import { MailSendError } from '@/common/errors';
import { AccountLockService } from '@/auth/account-lock/account-lock.service';
import { MailService } from '@/common/mail/mail.service';

import { TeamService } from './team.service';

import type { TestingModule } from '@nestjs/testing';

describe('TeamService.inviteTeamMember', () => {
  let service: TeamService;
  const send = jest.fn();
  const prisma = {
    user: { findUnique: jest.fn() },
    project: { findUnique: jest.fn() },
    invite: { create: jest.fn(), update: jest.fn() },
  };
  const config: Record<string, unknown> = {
    'app.homepageUrl': 'https://app.example.test',
    'globalConfig.isSelfHostedMode': true,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      firstName: 'Bob',
      lastName: 'Sender',
      email: 'bob@x.io',
    });
    prisma.project.findUnique.mockResolvedValue({ id: 'p1', name: 'Acme', subscriptionId: null });
    prisma.invite.create.mockImplementation(async ({ data }) => ({
      id: 'i1',
      code: 'invite-code',
      ...data,
    }));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TeamService,
        { provide: PrismaService, useValue: prisma },
        { provide: MailService, useValue: { send } },
        { provide: ConfigService, useValue: { get: (key: string) => config[key] } },
        { provide: AccountLockService, useValue: { apply: jest.fn() } },
      ],
    }).compile();

    service = module.get(TeamService);
  });

  it('stores both name parts but emails only the invitee first name', async () => {
    send.mockResolvedValue(undefined);

    await service.inviteTeamMember(
      'u1',
      'ann@x.io',
      'p1',
      { firstName: ' Ann ', lastName: 'Invitee' },
      Role.ADMIN,
    );

    expect(prisma.invite.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ firstName: 'Ann', lastName: 'Invitee' }),
    });
    expect(send).toHaveBeenCalledWith({
      to: 'ann@x.io',
      template: 'teamInvite',
      // Exact match: no `lastName` or full `name` for the recipient.
      personalisation: {
        firstName: 'Ann',
        inviterName: 'Bob Sender (bob@x.io)',
        teamName: 'Acme',
        url: 'https://app.example.test/auth/invite/invite-code',
      },
    });
  });

  it('marks the invite deleted and rethrows when the email fails', async () => {
    send.mockRejectedValue(new MailSendError());

    await expect(
      service.inviteTeamMember(
        'u1',
        'ann@x.io',
        'p1',
        { firstName: ' Ann ', lastName: 'Invitee' },
        Role.ADMIN,
      ),
    ).rejects.toBeInstanceOf(MailSendError);
    expect(prisma.invite.update).toHaveBeenCalledWith({
      where: { id: 'i1' },
      data: { deleted: true },
    });
  });
});

describe('TeamService.inviteTeamMember with a nameless inviter', () => {
  it('emails the inviter as just their email', async () => {
    const send = jest.fn().mockResolvedValue(undefined);
    const prisma = {
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'u1', firstName: null, lastName: null, email: 'bob@x.io' }),
      },
      project: {
        findUnique: jest.fn().mockResolvedValue({ id: 'p1', name: 'Acme', subscriptionId: null }),
      },
      invite: {
        create: jest.fn(async ({ data }) => ({ id: 'i1', code: 'c', ...data })),
        update: jest.fn(),
      },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TeamService,
        { provide: PrismaService, useValue: prisma },
        { provide: MailService, useValue: { send } },
        { provide: ConfigService, useValue: { get: () => true } },
        { provide: AccountLockService, useValue: { apply: jest.fn() } },
      ],
    }).compile();

    await module
      .get(TeamService)
      .inviteTeamMember(
        'u1',
        'cher@x.io',
        'p1',
        { firstName: 'Cher', lastName: 'Lee' },
        Role.ADMIN,
      );

    expect(prisma.invite.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ firstName: 'Cher', lastName: 'Lee' }),
    });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        personalisation: expect.objectContaining({
          firstName: 'Cher',
          // Nameless inviter: email only.
          inviterName: 'bob@x.io',
        }),
      }),
    );
  });
});
