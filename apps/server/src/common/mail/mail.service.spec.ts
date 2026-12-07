import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { AxiosError, AxiosHeaders } from 'axios';

import { MailSendError, MailServiceConfigError } from '@/common/errors';

import { MailService } from './mail.service';

import type { Logger } from '@nestjs/common';
import type { TestingModule } from '@nestjs/testing';

const API_URL = 'https://mail.example.test/v2/notifications/email';
const API_KEY = 'test-api-key';
const RESET_PERSONALISATION = {
  firstName: 'Ann',
  url: 'https://app/auth/password-reset/abc',
};

const baseConfig: Record<string, unknown> = {
  'mail.enabled': true,
  'mail.url': API_URL,
  'mail.apiKey': API_KEY,
  'mail.templates.verifyEmail': 'tpl-verify',
  'mail.templates.resetPassword': 'tpl-reset',
  'mail.templates.teamInvite': '',
};

const buildAxiosError = (response?: { status: number; data: unknown }): AxiosError => {
  const config = { headers: new AxiosHeaders({ Authorization: `ApiKey-v1 ${API_KEY}` }) };
  const error = new AxiosError(
    response ? 'Request failed' : 'connect ECONNREFUSED',
    response ? undefined : 'ECONNREFUSED',
    config,
  );
  if (response) {
    error.response = { ...response, statusText: '', headers: {}, config };
  }
  return error;
};

describe('MailService', () => {
  let service: MailService;
  let config: Record<string, unknown>;
  let errorLog: jest.SpyInstance;
  let infoLog: jest.SpyInstance;
  const post = jest.fn();

  beforeEach(async () => {
    config = { ...baseConfig };
    post.mockReset().mockResolvedValue({ status: 201, data: {} });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MailService,
        { provide: HttpService, useValue: { axiosRef: { post } } },
        { provide: ConfigService, useValue: { get: jest.fn((key: string) => config[key]) } },
      ],
    }).compile();

    service = module.get(MailService);
    const { logger } = service as unknown as { logger: Logger };
    errorLog = jest.spyOn(logger, 'error').mockImplementation(() => undefined);
    infoLog = jest.spyOn(logger, 'log').mockImplementation(() => undefined);
  });

  describe('printing email data', () => {
    const email = {
      to: 'a@example.com',
      template: 'verifyEmail' as const,
      personalisation: { url: 'https://app/auth/registration/secret-code' },
    };

    it('logs recipient and personalisation when MAIL_SERVICE_PRINT_ENABLED is on', async () => {
      config['mail.printEnabled'] = true;

      await service.send(email);

      const logged = infoLog.mock.calls.flat().join(' ');
      expect(logged).toContain('a@example.com');
      expect(logged).toContain('secret-code');
    });

    it('does not log personalisation when the flag is off', async () => {
      config['mail.enabled'] = false;

      await service.send(email);

      const logged = infoLog.mock.calls.flat().join(' ');
      expect(logged).not.toContain('secret-code');
      expect(logged).not.toContain('a@example.com');
    });
  });

  describe('when the service is disabled', () => {
    it('resolves without calling the provider', async () => {
      config['mail.enabled'] = false;

      await expect(
        service.send({
          to: 'a@example.com',
          template: 'verifyEmail',
          personalisation: { url: 'u' },
        }),
      ).resolves.toBeUndefined();
      expect(post).not.toHaveBeenCalled();
    });
  });

  describe('configuration errors', () => {
    it('throws MailServiceConfigError for a template with no configured ID', async () => {
      await expect(
        service.send({
          to: 'a@example.com',
          template: 'teamInvite',
          personalisation: {
            firstName: 'Ann',
            inviterName: 'Bob Lee (bob@x.io)',
            teamName: 'Acme',
            url: 'u',
          },
        }),
      ).rejects.toBeInstanceOf(MailServiceConfigError);
      expect(post).not.toHaveBeenCalled();
    });

    it('throws MailServiceConfigError when the API key is missing', async () => {
      config['mail.apiKey'] = '';

      await expect(
        service.send({
          to: 'a@example.com',
          template: 'verifyEmail',
          personalisation: { url: 'u' },
        }),
      ).rejects.toBeInstanceOf(MailServiceConfigError);
      expect(post).not.toHaveBeenCalled();
    });
  });

  describe('successful send', () => {
    it('posts the resolved template ID, recipient and personalisation with the API key header', async () => {
      await service.send({
        to: 'user@example.com',
        template: 'resetPassword',
        personalisation: RESET_PERSONALISATION,
      });

      expect(post).toHaveBeenCalledTimes(1);
      expect(post).toHaveBeenCalledWith(
        API_URL,
        {
          email_address: 'user@example.com',
          template_id: 'tpl-reset',
          personalisation: RESET_PERSONALISATION,
        },
        expect.objectContaining({ headers: { Authorization: `ApiKey-v1 ${API_KEY}` } }),
      );
    });
  });

  describe('provider errors', () => {
    it('throws MailSendError and logs the provider error body', async () => {
      post.mockRejectedValue(
        buildAxiosError({
          status: 400,
          data: { errors: [{ message: 'Missing personalisation' }] },
        }),
      );

      await expect(
        service.send({
          to: 'a@example.com',
          template: 'verifyEmail',
          personalisation: { url: 'u' },
        }),
      ).rejects.toBeInstanceOf(MailSendError);

      const logged = errorLog.mock.calls.flat().join(' ');
      expect(logged).toContain('400');
      expect(logged).toContain('Missing personalisation');
      expect(logged).not.toContain(API_KEY);
    });

    it('throws MailSendError on a network failure with no response', async () => {
      post.mockRejectedValue(buildAxiosError());

      await expect(
        service.send({
          to: 'a@example.com',
          template: 'verifyEmail',
          personalisation: { url: 'u' },
        }),
      ).rejects.toBeInstanceOf(MailSendError);

      const logged = errorLog.mock.calls.flat().join(' ');
      expect(logged).toContain('ECONNREFUSED');
      expect(logged).not.toContain(API_KEY);
    });
  });
});
