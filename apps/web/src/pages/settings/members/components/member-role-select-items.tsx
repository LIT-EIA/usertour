import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import { SelectItem } from '@usertour-packages/select';
import { useAppContext } from '@/contexts/app-context';
import { getAssignableRoles, getRoleLabelKey } from '@/utils/roles';

/** Role options the current user may assign: Super Admins any role, tenant Admins Admin or Creator. */
export const MemberRoleSelectItems = memo(() => {
  const { project } = useAppContext();
  const { t } = useTranslation();

  return (
    <>
      {getAssignableRoles(project?.role).map((role) => (
        <SelectItem key={role} value={role}>
          {t(getRoleLabelKey(role) ?? role)}
        </SelectItem>
      ))}
    </>
  );
});

MemberRoleSelectItems.displayName = 'MemberRoleSelectItems';
