import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import { getRoleLabelKey } from '@/utils/roles';

type MemberRoleLabelProps = {
  role: string | undefined;
};

/** Translated role name (e.g. "Super Admin"), or the raw value for an unknown role. */
export const MemberRoleLabel = memo(({ role }: MemberRoleLabelProps) => {
  const { t } = useTranslation();
  const labelKey = getRoleLabelKey(role);
  return <>{labelKey ? t(labelKey) : role}</>;
});

MemberRoleLabel.displayName = 'MemberRoleLabel';
