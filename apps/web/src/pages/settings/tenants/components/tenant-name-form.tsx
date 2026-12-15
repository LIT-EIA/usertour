'use client';

import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@usertour-packages/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@usertour-packages/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@usertour-packages/form';
import { Input } from '@usertour-packages/input';
import {
  useCreateTenantMutation,
  useUpdateProjectNameMutation,
} from '@usertour-packages/shared-hooks';
import { useToast } from '@usertour-packages/use-toast';
import { getErrorMessage } from '@usertour/helpers';
import { z } from 'zod';

import { Icons } from '@/components/atoms/icons';

import type { Tenant } from './tenant-list-row';
import type { TFunction } from 'i18next';

type TenantNameFormProps = {
  isOpen: boolean;
  /** Tenant to rename; without it, the dialog creates a tenant. */
  tenant?: Tenant;
  onClose: (changed: boolean) => void;
};

const MAX_TENANT_NAME_LENGTH = 100;

const createFormSchema = (t: TFunction) =>
  z.object({
    name: z
      .string()
      .trim()
      .min(1, { message: t('settings.tenants.create.nameRequired') })
      .max(MAX_TENANT_NAME_LENGTH),
  });

type FormValues = z.infer<ReturnType<typeof createFormSchema>>;

/** Dialog to create a tenant or rename one (Super Admins only). */
export const TenantNameForm = ({ isOpen, tenant, onClose }: TenantNameFormProps) => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { invoke: createTenant } = useCreateTenantMutation();
  const { invoke: renameTenant } = useUpdateProjectNameMutation();
  const [isLoading, setIsLoading] = useState(false);
  const formSchema = useMemo(() => createFormSchema(t), [t]);
  const keyPrefix = tenant ? 'settings.tenants.rename' : 'settings.tenants.create';

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: '' },
    mode: 'onChange',
  });

  useEffect(() => {
    if (isOpen) {
      form.reset({ name: tenant?.name ?? '' });
    }
  }, [isOpen, tenant?.name, form]);

  const handleOnSubmit = async ({ name }: FormValues) => {
    setIsLoading(true);
    try {
      const saved = tenant ? await renameTenant(tenant.id, name) : await createTenant(name);
      if (saved) {
        toast({ variant: 'success', title: t(`${keyPrefix}.success`) });
        onClose(true);
      }
    } catch (error) {
      toast({
        variant: 'destructive',
        title: `${t(`${keyPrefix}.failure`)}: ${getErrorMessage(error)}`,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const isUnchanged = !!tenant && form.watch('name').trim() === tenant.name;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose(false)}>
      <DialogContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleOnSubmit)}>
            <DialogHeader>
              <DialogTitle>{t(`${keyPrefix}.title`)}</DialogTitle>
            </DialogHeader>
            <div className="py-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('settings.tenants.create.nameLabel')}</FormLabel>
                    <FormControl>
                      <Input
                        placeholder={t('settings.tenants.create.namePlaceholder')}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" type="button" onClick={() => onClose(false)}>
                {t('settings.common.cancel')}
              </Button>
              <Button type="submit" disabled={isLoading || isUnchanged}>
                {isLoading && <Icons.spinner className="mr-2 h-4 w-4 animate-spin" />}
                {t(`${keyPrefix}.submit`)}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

TenantNameForm.displayName = 'TenantNameForm';
