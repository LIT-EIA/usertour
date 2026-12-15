'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@usertour-packages/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@usertour-packages/dialog';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@usertour-packages/form';
import { Delete2Icon, PlusIcon } from '@usertour-packages/icons';
import { Input } from '@usertour-packages/input';
import { useUpdateEnvironmentAllowedUrlsMutation } from '@usertour-packages/shared-hooks';
import { useToast } from '@usertour-packages/use-toast';
import { getErrorMessage } from '@usertour/helpers';
import { z } from 'zod';

import { Icons } from '@/components/atoms/icons';

import type { Environment } from '@usertour/types';
import type { TFunction } from 'i18next';

type EnvironmentAllowedUrlsFormProps = {
  isOpen: boolean;
  environment: Environment;
  onClose: () => void;
};

// Same limit as MAX_ALLOWED_URLS on the server
const MAX_ALLOWED_URLS = 50;
const ALLOWED_PROTOCOLS = ['http:', 'https:'];

const isHttpUrl = (value: string): boolean => {
  try {
    const url = new URL(value.trim());
    return ALLOWED_PROTOCOLS.includes(url.protocol) && !!url.hostname;
  } catch {
    return false;
  }
};

const createFormSchema = (t: TFunction) =>
  z.object({
    urls: z
      .array(
        z.object({
          value: z
            .string()
            .trim()
            .refine(isHttpUrl, { message: t('settings.environments.allowedUrls.invalidUrl') }),
        }),
      )
      .max(MAX_ALLOWED_URLS),
  });

type FormValues = z.infer<ReturnType<typeof createFormSchema>>;

const toFormValues = (environment: Environment): FormValues => ({
  urls: (environment.allowedUrls ?? []).map((value) => ({ value })),
});

/** Edit the URLs Usertour.js may serve an environment to (empty list: any URL). */
export const EnvironmentAllowedUrlsForm = ({
  isOpen,
  environment,
  onClose,
}: EnvironmentAllowedUrlsFormProps) => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { invoke } = useUpdateEnvironmentAllowedUrlsMutation();
  const [isLoading, setIsLoading] = useState(false);
  const formSchema = useMemo(() => createFormSchema(t), [t]);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: toFormValues(environment),
    mode: 'onChange',
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'urls' });

  useEffect(() => {
    if (isOpen) {
      form.reset(toFormValues(environment));
    }
  }, [isOpen, environment, form]);

  const handleAdd = useCallback(() => {
    append({ value: '' }, { shouldFocus: true });
  }, [append]);

  const handleOpenChange = useCallback(
    (open: boolean) => {
      if (!open) {
        onClose();
      }
    },
    [onClose],
  );

  const handleOnSubmit = async ({ urls }: FormValues) => {
    setIsLoading(true);
    try {
      const allowedUrls = urls.map(({ value }) => value.trim()).filter(Boolean);
      if (await invoke(environment.id, allowedUrls)) {
        toast({ variant: 'success', title: t('settings.environments.allowedUrls.success') });
        onClose();
      }
    } catch (error) {
      toast({
        variant: 'destructive',
        title: `${t('settings.environments.allowedUrls.failure')}: ${getErrorMessage(error)}`,
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleOnSubmit)}>
            <DialogHeader>
              <DialogTitle>{t('settings.environments.allowedUrls.title')}</DialogTitle>
              <DialogDescription>
                {t('settings.environments.allowedUrls.description')}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 py-4">
              {fields.map((item, index) => (
                <FormField
                  key={item.id}
                  control={form.control}
                  name={`urls.${index}.value`}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="sr-only">
                        {t('settings.environments.allowedUrls.urlLabel', { index: index + 1 })}
                      </FormLabel>
                      <div className="flex items-center gap-2">
                        <FormControl>
                          <Input
                            type="url"
                            inputMode="url"
                            autoComplete="off"
                            placeholder={t('settings.environments.allowedUrls.urlPlaceholder')}
                            {...field}
                          />
                        </FormControl>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          title={t('settings.environments.allowedUrls.removeButton', {
                            index: index + 1,
                          })}
                          aria-label={t('settings.environments.allowedUrls.removeButton', {
                            index: index + 1,
                          })}
                          onClick={() => remove(index)}
                        >
                          <Delete2Icon className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ))}
              <Button
                type="button"
                variant="outline"
                onClick={handleAdd}
                disabled={fields.length >= MAX_ALLOWED_URLS}
              >
                <PlusIcon className="mr-2 h-4 w-4" aria-hidden="true" />
                {t('settings.environments.allowedUrls.addButton')}
              </Button>
              <FormDescription>{t('settings.environments.allowedUrls.originNote')}</FormDescription>
            </div>
            <DialogFooter>
              <Button variant="outline" type="button" onClick={onClose}>
                {t('settings.common.cancel')}
              </Button>
              <Button type="submit" disabled={isLoading}>
                {isLoading && <Icons.spinner className="mr-2 h-4 w-4 animate-spin" />}
                {t('settings.environments.allowedUrls.saveButton')}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

EnvironmentAllowedUrlsForm.displayName = 'EnvironmentAllowedUrlsForm';
