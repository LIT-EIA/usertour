import type { Config } from './config.interface';

/** Shortest accepted token signing secret: 32 characters, e.g. `openssl rand -hex 32` gives 64. */
const MIN_JWT_SECRET_LENGTH = 32;

/** Read a token signing secret; refuse to start without a strong one (no default, no placeholder). */
const requireJwtSecret = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} environment variable is required (generate one with: openssl rand -hex 32)`,
    );
  }
  if (value.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `${name} must be at least ${MIN_JWT_SECRET_LENGTH} characters (generate one with: openssl rand -hex 32)`,
    );
  }
  return value;
};

const jwtSecret = requireJwtSecret('JWT_SECRET');
const jwtRefreshSecret = requireJwtSecret('JWT_REFRESH_SECRET');

if (jwtSecret === jwtRefreshSecret) {
  throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be different');
}

const config: Config = {
  nest: {
    port: process.env.NEST_SERVER_PORT ? Number.parseInt(process.env.NEST_SERVER_PORT) : 3000,
  },
  cors: {
    enabled: true,
  },
  swagger: {
    enabled: true,
    title: 'Nestjs FTW',
    description: 'The nestjs API description',
    version: '1.5',
    path: 'api',
  },
  graphql: {
    playgroundEnabled: true,
    debug: true,
    schemaDestination: './src/schema.graphql',
    sortSchema: true,
  },
  database: {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT ? Number.parseInt(process.env.DB_PORT) : 5432,
    user: process.env.POSTGRES_USER,
    password: process.env.POSTGRES_PASSWORD,
    database: process.env.POSTGRES_DB,
    schema: process.env.DB_SCHEMA,
    url: process.env.DATABASE_URL,
  },
  mail: {
    enabled: process.env.MAIL_SERVICE_ENABLED === 'true',
    printEnabled: process.env.MAIL_SERVICE_PRINT_ENABLED === 'true',
    url: process.env.MAIL_SERVICE_URL || '',
    apiKey: process.env.MAIL_SERVICE_API_KEY || '',
    // One provider template ID per logical template.
    templates: {
      verifyEmail: process.env.MAIL_SERVICE_TEMPLATE_VERIFY_EMAIL || '',
      resetPassword: process.env.MAIL_SERVICE_TEMPLATE_RESET_PASSWORD || '',
      teamInvite: process.env.MAIL_SERVICE_TEMPLATE_TEAM_INVITE || '',
      mfaCode: process.env.MAIL_SERVICE_TEMPLATE_MFA_CODE || '',
    },
  },
  redis: {
    host: process.env.Redis_HOST,
    port: process.env.Redis_PORT ? Number.parseInt(process.env.Redis_PORT) : 6379,
    password: process.env.Redis_PASS,
  },
  app: {
    homepageUrl: process.env.APP_HOMEPAGE_URL || '',
    apiUrl: process.env.API_URL || '',
    docUrl: process.env.DOC_URL || '',
  },
  aws: {
    s3: {
      region: process.env.AWS_S3_REGION,
      endpoint: process.env.AWS_S3_ENDPOINT,
      accessKeyId: process.env.AWS_S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_S3_SECRET_ACCESS_KEY,
      bucket: process.env.AWS_S3_BUCKET,
      domain: process.env.AWS_S3_DOMAIN,
    },
  },
  stripe: {
    apiKey: process.env.STRIPE_API_KEY || 'test',
    webhookSecret: {
      account: process.env.STRIPE_ACCOUNT_WEBHOOK_SECRET || 'test',
      accountTest: process.env.STRIPE_ACCOUNT_TEST_WEBHOOK_SECRET || 'test',
    },
    sessionSuccessUrl: process.env.STRIPE_SESSION_SUCCESS_URL || '',
    sessionCancelUrl: process.env.STRIPE_SESSION_CANCEL_URL || '',
    portalReturnUrl: process.env.STRIPE_PORTAL_RETURN_URL || '',
  },

  auth: {
    redirectUrl: process.env.LOGIN_REDIRECT_URL || '/env/1/flows',
    cookie: {
      secure: process.env.USERTOUR_COOKIE_SECURE === 'true',
      domain: process.env.USERTOUR_COOKIE_DOMAIN,
    },
    email: {
      resendApiKey: process.env.RESEND_API_KEY || 'test',
    },
    jwt: {
      secret: jwtSecret,
      refreshSecret: jwtRefreshSecret,
      expiresIn: process.env.JWT_EXPIRATION_TIME || '1h',
      refreshExpiresIn: process.env.JWT_REFRESH_EXPIRATION_TIME || '7d',
    },
    mfa: {
      enabled: process.env.MFA_ENABLED === 'true',
      codeSecret: process.env.MFA_CODE_SECRET || '',
    },
    // Third-party (OAuth) sign-in is removed. In invite-only mode (the default) accounts can
    // only be created from a valid team invite; set AUTH_INVITE_ONLY=false to re-open
    // self-registration via magic link.
    inviteOnly: process.env.AUTH_INVITE_ONLY !== 'false',
  },
  content: {
    limit: {
      survey: process.env.SURVEY_CONTENT_LIMIT
        ? Number.parseInt(process.env.SURVEY_CONTENT_LIMIT)
        : -1,
    },
  },
  globalConfig: {
    enabledBillingUsers: process.env.ENABLED_BILLING_USERS?.split(',') || [],
    isSelfHostedMode: process.env.IS_SELF_HOSTED_MODE !== 'false',
  },
  integration: {
    salesforce: {
      clientId: process.env.SALESFORCE_CLIENT_ID || '',
      clientSecret: process.env.SALESFORCE_CLIENT_SECRET || '',
      callbackUrl: process.env.SALESFORCE_CALLBACK_URL || '',
      loginUrl: process.env.SALESFORCE_LOGIN_URL || '',
      sandboxLoginUrl: process.env.SALESFORCE_SANDBOX_LOGIN_URL || 'https://test.salesforce.com',
    },
  },
  googleFonts: {
    apiKey: process.env.GOOGLE_FONTS_API_KEY || '',
  },
};

export default (): Config => config;
