import { Logger } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';

import { InvalidVerificationSession, MailSendError, MailServiceConfigError } from '@/common/errors';

import { SendMagicLinkEmailProcessor, SendResetPasswordEmailProcessor } from './auth.processor';
import { AuthService } from './auth.service';

import type { Job } from 'bullmq';

// AuthService imports ESM-only packages Jest can't parse, so mock it.
jest.mock('./auth.service', () => ({ AuthService: class {} }));

const buildJob = (sessionId: string): Job<{ sessionId: string }> =>
  ({ id: 'job-1', data: { sessionId }, attemptsMade: 0, opts: { attempts: 5 } }) as Job<{
    sessionId: string;
  }>;

describe('email queue processors', () => {
  const authService = {
    sendMagicLinkEmailBySessionId: jest.fn(),
    sendResetPasswordEmailBySessionId: jest.fn(),
  };
  const magicLink = new SendMagicLinkEmailProcessor(authService as unknown as AuthService);
  const resetPassword = new SendResetPasswordEmailProcessor(authService as unknown as AuthService);

  beforeAll(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('completes when the email is sent', async () => {
    authService.sendMagicLinkEmailBySessionId.mockResolvedValue(undefined);

    await expect(magicLink.process(buildJob('s1'))).resolves.toBeUndefined();
    expect(authService.sendMagicLinkEmailBySessionId).toHaveBeenCalledWith('s1');
  });

  it('rethrows a send failure so BullMQ retries the job', async () => {
    const error = new MailSendError();
    authService.sendResetPasswordEmailBySessionId.mockRejectedValue(error);

    await expect(resetPassword.process(buildJob('s2'))).rejects.toBe(error);
  });

  it.each([
    ['missing mail configuration', new MailServiceConfigError()],
    ['an unknown session', new InvalidVerificationSession()],
  ])('fails without retrying on %s', async (_, error) => {
    authService.sendMagicLinkEmailBySessionId.mockRejectedValue(error);

    await expect(magicLink.process(buildJob('s3'))).rejects.toBeInstanceOf(UnrecoverableError);
  });
});
