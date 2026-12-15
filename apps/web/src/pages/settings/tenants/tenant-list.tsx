import { useCallback, useState } from 'react';

import { Separator } from '@usertour-packages/separator';
import { useListTenantsQuery } from '@usertour-packages/shared-hooks';

import { useAppContext } from '@/contexts/app-context';

import { SettingsContent } from '../components/content';
import { TenantListContent } from './components/tenant-list-content';
import { TenantListHeader } from './components/tenant-list-header';
import { TenantNameForm } from './components/tenant-name-form';

import type { Tenant } from './components/tenant-list-row';

/** Every tenant of the instance (Super Admins only; the server refuses anyone else). */
export const SettingsTenantList = () => {
  const {
    data: tenants,
    loading,
    refetch,
  } = useListTenantsQuery({
    fetchPolicy: 'cache-and-network',
  });
  const { project, refetch: refetchAppContext } = useAppContext();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  // Tenant being renamed; undefined while creating one.
  const [renamedTenant, setRenamedTenant] = useState<Tenant | undefined>();

  const handleCreate = useCallback(() => {
    setRenamedTenant(undefined);
    setIsDialogOpen(true);
  }, []);

  const handleRename = useCallback((tenant: Tenant) => {
    setRenamedTenant(tenant);
    setIsDialogOpen(true);
  }, []);

  const handleDialogClose = useCallback(
    (changed: boolean) => {
      setIsDialogOpen(false);
      if (!changed) {
        return;
      }
      refetch();
      // The current tenant's name also shows in the user menu.
      if (renamedTenant?.id === project?.id) {
        refetchAppContext();
      }
    },
    [refetch, refetchAppContext, renamedTenant?.id, project?.id],
  );

  return (
    <SettingsContent>
      <TenantListHeader onCreate={handleCreate} />
      <Separator />
      <TenantListContent tenants={tenants} loading={loading} onRename={handleRename} />
      <TenantNameForm isOpen={isDialogOpen} tenant={renamedTenant} onClose={handleDialogClose} />
    </SettingsContent>
  );
};

SettingsTenantList.displayName = 'SettingsTenantList';
