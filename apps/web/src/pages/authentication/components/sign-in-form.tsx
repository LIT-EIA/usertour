'use client';

import React, { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@usertour-packages/button';
import { CardContent } from '@usertour-packages/card';
import { Checkbox } from '@usertour-packages/checkbox';
import { getErrorMessage } from '@usertour/helpers';
import { useForm } from 'react-hook-form';
import * as z from 'zod';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@usertour-packages/form';
import { GithubIcon, GoogleIcon, SpinnerIcon } from '@usertour-packages/icons';
import { Input } from '@usertour-packages/input';
import { useToast } from '@usertour-packages/use-toast';
import { Link } from 'react-router-dom';
import { apiUrl } from '@/utils/env';
import {
  LoginMutationVariables,
  useGetAuthConfigQuery,
  useLoginMutation,
  useResendMfaCodeMutation,
  useVerifyMfaCodeMutation,
} from '@usertour-packages/shared-hooks';
import { useTranslation } from 'react-i18next';

// Form validation schema
const signinFormSchema = z.object({
  email: z
    .string({
      required_error: 'Please select an email to display.',
    })
    .email(),
  password: z.string().max(160).min(4),
});

type SigninFormValues = z.infer<typeof signinFormSchema>;

const defaultValues: Partial<SigninFormValues> = {
  email: '',
  password: '',
};

type AuthProvider = 'email' | 'google' | 'github';
type AuthConfigItem = {
  provider: AuthProvider;
};

// Context type definition
type SignInContextType = {
  isLoading: boolean;
  isGoogleAuthLoading: boolean;
  isGithubAuthLoading: boolean;
  setIsLoading: (value: boolean) => void;
  setIsGoogleAuthLoading: (value: boolean) => void;
  setIsGithubAuthLoading: (value: boolean) => void;
  isGoogleAuthEnabled: boolean;
  isGithubAuthEnabled: boolean;
  isEmailAuthEnabled: boolean;
  handleLogin: (provider: 'github' | 'google') => void;
  toast: ReturnType<typeof useToast>['toast'];
  showError: (title: string) => void;
  form: ReturnType<typeof useForm<SigninFormValues>>;
  onSubmit: (data: SigninFormValues) => Promise<void>;
};

// Create context
const SignInContext = React.createContext<SignInContextType | undefined>(undefined);

// Custom hook for using SignIn context
const useSignInContext = () => {
  const context = React.useContext(SignInContext);
  if (!context) {
    throw new Error('useSignInContext must be used within a SignInProvider');
  }
  return context;
};

// Root component with context provider
interface SignInRootProps {
  children: React.ReactNode;
  inviteCode?: string;
}

const SignInRoot = (props: SignInRootProps) => {
  const { children, inviteCode } = props;
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isGoogleAuthLoading, setIsGoogleAuthLoading] = useState<boolean>(false);
  const [isGithubAuthLoading, setIsGithubAuthLoading] = useState<boolean>(false);
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const { invoke } = useLoginMutation();
  const { toast } = useToast();
  const { data: authConfig } = useGetAuthConfigQuery();

  // Show all auth options by default when config is loading
  // Only disable if explicitly set to false in config
  const isEmailAuthEnabled =
    !authConfig || authConfig.some((item: AuthConfigItem) => item.provider === 'email');
  const isGithubAuthEnabled =
    !authConfig || authConfig.some((item: AuthConfigItem) => item.provider === 'github');
  const isGoogleAuthEnabled =
    !authConfig || authConfig.some((item: AuthConfigItem) => item.provider === 'google');

  const form = useForm<SigninFormValues>({
    resolver: zodResolver(signinFormSchema),
    defaultValues,
    mode: 'onChange',
  });

  const showError = (title: string) => {
    toast({
      variant: 'destructive',
      title,
    });
  };

  const handleLogin = (provider: 'github' | 'google') => {
    if (provider === 'google') {
      setIsGoogleAuthLoading(true);
    } else if (provider === 'github') {
      setIsGithubAuthLoading(true);
    }
    if (inviteCode) {
      console.log('sign in inviteCode', inviteCode);
      window.location.href = `${apiUrl}/api/auth/${provider}?inviteCode=${inviteCode}`;
    } else {
      window.location.href = `${apiUrl}/api/auth/${provider}`;
    }
  };

  const onSubmit = async (data: SigninFormValues) => {
    try {
      setIsLoading(true);
      const variables: LoginMutationVariables = { ...data };
      if (inviteCode) {
        variables.inviteCode = inviteCode;
      }
      const ret = await invoke(variables);
      if (ret?.mfaRequired && ret.mfaToken) {
        // Password OK: the server emailed a code and wants it before starting a session.
        setMfaToken(ret.mfaToken);
        setIsLoading(false);
        return;
      }
      if (ret?.redirectUrl) {
        window.location.href = ret.redirectUrl;
      }
      setIsLoading(false);
    } catch (error) {
      showError(getErrorMessage(error));
      setIsLoading(false);
    }
  };

  return (
    <SignInContext.Provider
      value={{
        isLoading,
        isGoogleAuthLoading,
        isGithubAuthLoading,
        setIsLoading,
        setIsGoogleAuthLoading,
        setIsGithubAuthLoading,
        handleLogin,
        toast,
        showError,
        form,
        onSubmit,
        isGoogleAuthEnabled,
        isGithubAuthEnabled,
        isEmailAuthEnabled,
      }}
    >
      {mfaToken ? (
        <SignInMfaStep
          mfaToken={mfaToken}
          onBack={() => {
            setMfaToken(null);
            form.resetField('password');
          }}
        />
      ) : (
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>{children}</form>
        </Form>
      )}
    </SignInContext.Provider>
  );
};

SignInRoot.displayName = 'SignInRoot';

const MFA_CODE_PATTERN = /^\d{6}$/;

type MfaFormValues = { code: string; rememberDevice: boolean };

interface SignInMfaStepProps {
  mfaToken: string;
  onBack: () => void;
}

// Second login step when the server requires an emailed code (MFA_ENABLED on the server).
const SignInMfaStep = (props: SignInMfaStepProps) => {
  const { mfaToken, onBack } = props;
  const { t } = useTranslation();
  const { toast } = useToast();
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const { invoke: verifyCode } = useVerifyMfaCodeMutation();
  const { invoke: resendCode } = useResendMfaCodeMutation();

  const mfaFormSchema = z.object({
    code: z.string().trim().regex(MFA_CODE_PATTERN, t('auth.mfa.codeInvalid')),
    rememberDevice: z.boolean(),
  });
  const form = useForm<MfaFormValues>({
    resolver: zodResolver(mfaFormSchema),
    // Unchecked by default: remembering a device is an explicit choice (shared computers).
    defaultValues: { code: '', rememberDevice: false },
  });

  const showError = (error: unknown) => {
    toast({ variant: 'destructive', title: getErrorMessage(error) });
  };

  const onSubmit = async ({ code, rememberDevice }: MfaFormValues) => {
    setIsVerifying(true);
    try {
      const ret = await verifyCode(mfaToken, code.trim(), rememberDevice);
      if (ret?.redirectUrl) {
        window.location.href = ret.redirectUrl;
        return;
      }
    } catch (error) {
      showError(error);
      form.resetField('code');
    }
    setIsVerifying(false);
  };

  const onResend = async () => {
    setIsResending(true);
    try {
      if (await resendCode(mfaToken)) {
        toast({ title: t('auth.mfa.resendSuccess') });
        form.resetField('code');
      }
    } catch (error) {
      showError(error);
    }
    setIsResending(false);
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)}>
        <CardContent className="grid gap-4">
          <div className="grid gap-1 text-center">
            <h2 className="text-lg font-semibold">{t('auth.mfa.title')}</h2>
            <p className="text-sm text-muted-foreground">{t('auth.mfa.description')}</p>
          </div>
          <FormField
            control={form.control}
            name="code"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('auth.mfa.codeLabel')}</FormLabel>
                <FormControl>
                  <Input
                    placeholder={t('auth.mfa.codePlaceholder')}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    autoFocus
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="rememberDevice"
            render={({ field }) => (
              <FormItem className="flex flex-row items-center space-x-2 space-y-0">
                <FormControl>
                  <Checkbox
                    checked={field.value}
                    onCheckedChange={(checked) => field.onChange(checked === true)}
                  />
                </FormControl>
                <FormLabel className="text-sm font-normal">
                  {t('auth.mfa.rememberDevice')}
                </FormLabel>
              </FormItem>
            )}
          />
          <Button className="w-full" type="submit" disabled={isVerifying}>
            {isVerifying && <SpinnerIcon className="mr-2 h-4 w-4 animate-spin" />}
            {t('auth.mfa.submitButton')}
          </Button>
          <div className="flex flex-row justify-between">
            <Button type="button" variant="link" className="px-0" onClick={onBack}>
              {t('auth.mfa.backToSignIn')}
            </Button>
            <Button
              type="button"
              variant="link"
              className="px-0"
              onClick={onResend}
              disabled={isResending}
            >
              {isResending && <SpinnerIcon className="mr-2 h-4 w-4 animate-spin" />}
              {t('auth.mfa.resendButton')}
            </Button>
          </div>
        </CardContent>
      </form>
    </Form>
  );
};

SignInMfaStep.displayName = 'SignInMfaStep';

// Social providers component
const SignInSocialProviders = () => {
  const {
    handleLogin,
    isGoogleAuthLoading,
    isGithubAuthLoading,
    isGoogleAuthEnabled,
    isGithubAuthEnabled,
  } = useSignInContext();
  const { t } = useTranslation();

  if (!isGoogleAuthEnabled && !isGithubAuthEnabled) return null;

  return (
    <div className="flex flex-row gap-2 w-full">
      {isGoogleAuthEnabled && (
        <Button
          variant="outline"
          className="flex-1"
          type="button"
          onClick={() => handleLogin('google')}
          disabled={isGoogleAuthLoading}
        >
          {isGoogleAuthLoading && <SpinnerIcon className="w-4 h-4 animate-spin mr-1" />}
          <GoogleIcon className="w-4 h-4 mr-2" />
          {isGoogleAuthLoading ? t('auth.social.signingIn') : t('auth.social.continueWithGoogle')}
        </Button>
      )}
      {isGithubAuthEnabled && (
        <Button
          variant="outline"
          className="flex-1"
          type="button"
          onClick={() => handleLogin('github')}
          disabled={isGithubAuthLoading}
        >
          {isGithubAuthLoading && <SpinnerIcon className="w-4 h-4 animate-spin mr-1" />}
          <GithubIcon className="w-4 h-4 mr-2" />
          {isGithubAuthLoading ? t('auth.social.signingIn') : t('auth.social.continueWithGithub')}
        </Button>
      )}
    </div>
  );
};

SignInSocialProviders.displayName = 'SignInSocialProviders';

// Divider component
const SignInDivider = () => {
  const { isGoogleAuthEnabled, isGithubAuthEnabled, isEmailAuthEnabled } = useSignInContext();
  const { t } = useTranslation();

  // Only show divider if we have both social providers and email auth enabled
  if (!(isGoogleAuthEnabled || isGithubAuthEnabled) || !isEmailAuthEnabled) return null;

  return (
    <div className="relative w-full">
      <div className="absolute inset-0 flex items-center">
        <div className="w-full border-t border-gray-100 text-gray-50 dark:border-border" />
      </div>
      <div className="relative flex justify-center text-sm leading-5">
        <span className="px-2 font-medium bg-white text-background-accent dark:text-foreground/60 dark:bg-background">
          {t('auth.social.divider')}
        </span>
      </div>
    </div>
  );
};

SignInDivider.displayName = 'SignInDivider';

// Form component
interface SignInFormProps {
  buttonText?: string;
}

const SignInForm = (props: SignInFormProps) => {
  const { t } = useTranslation();
  const { buttonText = t('auth.signIn.submitButton') } = props;
  const { form, isLoading, isEmailAuthEnabled } = useSignInContext();

  // Don't render form if email auth is disabled
  if (!isEmailAuthEnabled) return null;

  return (
    <>
      <div className="grid gap-2">
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('auth.signIn.emailLabel')}</FormLabel>
              <FormControl>
                <Input
                  placeholder={t('auth.signIn.emailPlaceholder')}
                  type="email"
                  autoComplete="email"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>
      <div className="grid gap-2">
        <FormField
          control={form.control}
          name="password"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('auth.signIn.passwordLabel')}</FormLabel>
              <FormControl>
                <Input
                  placeholder={t('auth.signIn.passwordPlaceholder')}
                  type="password"
                  autoComplete="current-password"
                  {...field}
                />
              </FormControl>
              <FormMessage />
              <div className="flex flex-row justify-end">
                <span className="text-sm font-medium text-muted-foreground leading-none">
                  <Link to="/auth/reset-password" className="hover:text-primary">
                    {t('auth.signIn.forgotPassword')}
                  </Link>
                </span>
              </div>
            </FormItem>
          )}
        />
      </div>
      <Button className="w-full" type="submit" disabled={isLoading}>
        {isLoading && <SpinnerIcon className="mr-2 h-4 w-4 animate-spin" />}
        {buttonText}
      </Button>
    </>
  );
};

SignInForm.displayName = 'SignInForm';

export { SignInSocialProviders, SignInDivider, SignInForm, SignInRoot };
