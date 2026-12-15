import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import * as z from 'zod';

import { Button } from '@usertour-packages/button';
import { CardContent } from '@usertour-packages/card';
import { Checkbox } from '@usertour-packages/checkbox';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@usertour-packages/form';
import { SpinnerIcon } from '@usertour-packages/icons';
import { Input } from '@usertour-packages/input';
import {
  useResendMfaCodeMutation,
  useVerifyMfaCodeMutation,
} from '@usertour-packages/shared-hooks';
import { useToast } from '@usertour-packages/use-toast';
import { getErrorMessage } from '@usertour/helpers';

const MFA_CODE_PATTERN = /^\d{6}$/;

type MfaFormValues = { code: string; rememberDevice: boolean };

export interface MfaCodeStepProps {
  mfaToken: string;
  onBack: () => void;
}

/** Emailed-code step after a password login or a signup, when MFA_ENABLED is on (server). */
export const MfaCodeStep = (props: MfaCodeStepProps) => {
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

MfaCodeStep.displayName = 'MfaCodeStep';
