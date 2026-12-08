/** Recipient name: first name only. */
export type PersonNameFields = {
  firstName: string;
};

/** Placeholders each provider template must declare, by template name. */
export interface MailPersonalisationMap {
  /** Sign-up email verification. */
  verifyEmail: {
    url: string;
  };
  /** Password reset link. */
  resetPassword: PersonNameFields & {
    url: string;
  };
  /** Invitation to join a project (team). */
  teamInvite: PersonNameFields & {
    /** "Full Name (email)", or just the email. */
    inviterName: string;
    teamName: string;
    url: string;
  };
  /** One-time login code (MFA). Both are the date the code was issued (no time). */
  mfaCode: PersonNameFields & {
    /** French, e.g. "7 décembre 2026". */
    dateFR: string;
    /** English, e.g. "December 7, 2026". */
    dateEN: string;
    verificationCode: string;
  };
}

/** Logical template name; `mail.templates` maps it to a provider ID. */
export type MailTemplate = keyof MailPersonalisationMap;

/** `MailService.send` args, typed per template. */
export type SendMailOptions<T extends MailTemplate = MailTemplate> = {
  to: string;
  template: T;
  personalisation: MailPersonalisationMap[T];
};

/** Request body of the provider's notification API. */
export interface MailProviderRequestBody {
  email_address: string;
  template_id: string;
  personalisation: Record<string, string>;
}
