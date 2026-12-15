'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@usertour-packages/card';
import {
  RegistrationFormFields,
  RegistrationRoot,
  RegistrationSubmitButton,
} from './components/registration-form';
import { useTranslation } from 'react-i18next';

const Registration = () => {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader className="space-y-1 text-center">
        <CardTitle as="h1" className="text-2xl font-semibold tracking-tight">
          {t('auth.signUp.title')}
        </CardTitle>
        <CardDescription className="text-sm text-muted-foreground">
          Enter your email and password below to login your account
        </CardDescription>
      </CardHeader>
      {/* Inside the card: after signup the root swaps the form for the MFA code step. */}
      <RegistrationRoot>
        <CardContent className="grid gap-4">
          <RegistrationFormFields />
          <RegistrationSubmitButton />
        </CardContent>
      </RegistrationRoot>
    </Card>
  );
};

Registration.displayName = 'Registration';

export { Registration };
