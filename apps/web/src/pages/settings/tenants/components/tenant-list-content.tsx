import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import { ListSkeleton } from '@/components/molecules/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@usertour-packages/table';

import { TenantListRow } from './tenant-list-row';

import type { Tenant } from './tenant-list-row';

type TenantListContentProps = {
  tenants: Tenant[] | undefined;
  loading: boolean;
  onRename: (tenant: Tenant) => void;
};

export const TenantListContent = memo(({ tenants, loading, onRename }: TenantListContentProps) => {
  const { t } = useTranslation();

  if (loading && !tenants) {
    return <ListSkeleton />;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('settings.tenants.columns.name')}</TableHead>
          <TableHead>{t('settings.tenants.columns.createdAt')}</TableHead>
          <TableHead>
            <span className="sr-only">{t('common.actionsColumn')}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {tenants?.length ? (
          tenants.map((tenant) => (
            <TenantListRow key={tenant.id} tenant={tenant} onRename={onRename} />
          ))
        ) : (
          <TableRow>
            <TableCell colSpan={3} className="h-24 text-center">
              {t('settings.tenants.empty')}
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
});

TenantListContent.displayName = 'TenantListContent';
