import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import { PlusIcon } from '@radix-ui/react-icons';
import { Button } from '@usertour-packages/button';

type TenantListHeaderProps = {
  onCreate: () => void;
};

export const TenantListHeader = memo(({ onCreate }: TenantListHeaderProps) => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col space-y-2">
      <div className="flex flex-row justify-between">
        <h2 className="text-2xl font-semibold tracking-tight">{t('settings.tenants.title')}</h2>
        <Button onClick={onCreate} className="flex-none">
          <PlusIcon className="w-4 h-4" aria-hidden="true" />
          {t('settings.tenants.newButton')}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{t('settings.tenants.description')}</p>
    </div>
  );
});

TenantListHeader.displayName = 'TenantListHeader';
