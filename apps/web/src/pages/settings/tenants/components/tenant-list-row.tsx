import { memo, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@usertour-packages/badge';
import { Button } from '@usertour-packages/button';
import { useActiveUserProjectMutation } from '@usertour-packages/shared-hooks';
import { TableCell, TableRow } from '@usertour-packages/table';
import { useToast } from '@usertour-packages/use-toast';
import { getErrorMessage } from '@usertour/helpers';

import { useAppContext } from '@/contexts/app-context';
import { formatDate } from '@/utils/common';

export type Tenant = { id: string; name: string; createdAt: string };

type TenantListRowProps = {
  tenant: Tenant;
  onRename: (tenant: Tenant) => void;
};

export const TenantListRow = memo(({ tenant, onRename }: TenantListRowProps) => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { project, userInfo } = useAppContext();
  const { invoke } = useActiveUserProjectMutation();
  const [isOpening, setIsOpening] = useState(false);
  const isCurrent = project?.id === tenant.id;

  const handleRename = useCallback(() => onRename(tenant), [onRename, tenant]);

  const handleOpen = useCallback(async () => {
    if (!userInfo?.id) {
      return;
    }
    setIsOpening(true);
    try {
      await invoke(userInfo.id, tenant.id);
      // Same as the user menu: reload so every query picks up the new tenant.
      window.location.assign(`/project/${tenant.id}/settings/tenants`);
    } catch (error) {
      toast({
        variant: 'destructive',
        title: `${t('settings.tenants.openFailure')}: ${getErrorMessage(error)}`,
      });
      setIsOpening(false);
    }
  }, [invoke, tenant.id, t, toast, userInfo?.id]);

  return (
    <TableRow>
      <TableCell>
        <span className="mr-2">{tenant.name}</span>
        {isCurrent && <Badge variant="outline">{t('settings.tenants.currentBadge')}</Badge>}
      </TableCell>
      <TableCell>{formatDate(new Date(tenant.createdAt), 'PPpp')}</TableCell>
      <TableCell className="space-x-2 text-right">
        <Button
          variant="outline"
          size="sm"
          onClick={handleRename}
          aria-label={`${t('settings.tenants.rename.button')} ${tenant.name}`}
        >
          {t('settings.tenants.rename.button')}
        </Button>
        {!isCurrent && (
          <Button
            variant="outline"
            size="sm"
            onClick={handleOpen}
            disabled={isOpening}
            aria-label={`${t('settings.tenants.openButton')} ${tenant.name}`}
          >
            {t('settings.tenants.openButton')}
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
});

TenantListRow.displayName = 'TenantListRow';
