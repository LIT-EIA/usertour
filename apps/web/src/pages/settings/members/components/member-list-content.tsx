import { ListSkeleton } from '@/components/molecules/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@usertour-packages/table';
import { MemberListAction } from './member-list-action';
import { MemberRoleLabel } from './member-role-label';
import type { TeamMember } from '@usertour/types';
import { TeamMemberLockState } from '@usertour/types';
import { useMemberContext } from '@/contexts/member-context';
import { Badge } from '@usertour-packages/badge';
import { UserAvatar } from '@/components/molecules/user-avatar';
import { useTranslation } from 'react-i18next';

interface MemberListContentTableRowProps {
  data: TeamMember;
}
const MemberListContentTableRow = (props: MemberListContentTableRowProps) => {
  const { data } = props;
  const { t } = useTranslation();

  return (
    <TableRow className="cursor-pointer">
      <TableCell>
        <div className="flex flex-row items-center gap-2">
          <UserAvatar email={data.email} name={data.name} decorative />
          <span>{data.name}</span>
          {data.isInvite && <Badge variant="success">{t('settings.team.invitePending')}</Badge>}
          {data.lockState && data.lockState !== TeamMemberLockState.NONE && (
            <Badge variant="destructive">{t(`settings.team.lockStates.${data.lockState}`)}</Badge>
          )}
        </div>
      </TableCell>
      <TableCell>{data.email}</TableCell>
      <TableCell>
        <MemberRoleLabel role={data.role} />
      </TableCell>
      {/* <TableCell>{format(new Date(data.createdAt), 'PPpp')}</TableCell> */}
      <TableCell>
        <MemberListAction data={data} />
      </TableCell>
    </TableRow>
  );
};

export const MemberListContent = () => {
  const { members, loading } = useMemberContext();
  const { t } = useTranslation();

  if (loading) {
    return <ListSkeleton />;
  }
  const isEmpty = members && members.length === 0;

  return (
    <>
      <div className="rounded-md border-none">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('settings.team.columns.name')}</TableHead>
              <TableHead>{t('settings.team.columns.email')}</TableHead>
              <TableHead>{t('settings.team.columns.role')}</TableHead>
              {/* <TableHead>CreatedAt</TableHead> */}
              <TableHead>
                <span className="sr-only">{t('common.actionsColumn')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!isEmpty &&
              members?.map((member: TeamMember) => {
                const key = member.isInvite ? member.inviteId : member.userId;
                return <MemberListContentTableRow data={member} key={key} />;
              })}
            {isEmpty && (
              <TableRow>
                <TableCell className="h-24 text-center">{t('dataTable.noResults')}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </>
  );
};

MemberListContent.displayName = 'MemberListContent';
