import { HttpService } from '@nestjs/axios';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isAxiosError } from 'axios';

import { MailSendError, MailServiceConfigError } from '@/common/errors';

import type { MailProviderRequestBody, MailTemplate, SendMailOptions } from './mail.types';

/** Keeps a hung provider call from blocking a worker. */
const MAIL_REQUEST_TIMEOUT_MS = 10_000;
const AUTH_HEADER_SCHEME = 'ApiKey-v1';

/** Sends templated email via the provider; templates live provider-side. */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Send one email; no-op unless `MAIL_SERVICE_ENABLED` is `true`.
   * @throws MailServiceConfigError if URL, API key or template ID is missing.
   * @throws MailSendError if the provider call fails.
   */
  async send<T extends MailTemplate>({
    to,
    template,
    personalisation,
  }: SendMailOptions<T>): Promise<void> {
    if (this.configService.get<boolean>('mail.printEnabled')) {
      this.logger.log(`Email data: ${JSON.stringify({ to, template, personalisation })}`);
    }

    if (!this.configService.get<boolean>('mail.enabled')) {
      this.logger.log(`Mail service disabled; skipped sending "${template}" email`);
      return;
    }

    const url = this.configService.get<string>('mail.url');
    const apiKey = this.configService.get<string>('mail.apiKey');
    if (!url || !apiKey) {
      this.logger.error('Mail service is enabled but MAIL_SERVICE_URL or API key is not set');
      throw new MailServiceConfigError();
    }

    const templateId = this.resolveTemplateId(template);
    const body: MailProviderRequestBody = {
      email_address: to,
      template_id: templateId,
      personalisation,
    };

    try {
      await this.httpService.axiosRef.post(url, body, {
        headers: { Authorization: `${AUTH_HEADER_SCHEME} ${apiKey}` },
        timeout: MAIL_REQUEST_TIMEOUT_MS,
      });
    } catch (error) {
      // Raw AxiosError headers hold the API key: never log it.
      this.logger.error(`Failed to send "${template}" email: ${describeProviderError(error)}`);
      throw new MailSendError();
    }

    this.logger.log(`Sent "${template}" email`);
  }

  private resolveTemplateId(template: MailTemplate): string {
    const templateId = this.configService.get<string>(`mail.templates.${template}`);
    if (!templateId) {
      this.logger.error(`No provider template ID configured for "${template}"`);
      throw new MailServiceConfigError();
    }
    return templateId;
  }
}

/** Summarise a failure; network errors have no response. */
const describeProviderError = (error: unknown): string => {
  if (!isAxiosError(error)) {
    return error instanceof Error ? error.message : String(error);
  }
  if (!error.response) {
    return `no response from provider (${error.code ?? error.message})`;
  }
  const { status, data } = error.response;
  const details = typeof data === 'string' ? data : JSON.stringify(data ?? null);
  return `provider responded ${status}: ${details}`;
};
