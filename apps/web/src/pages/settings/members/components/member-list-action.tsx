import { DotsHorizontalIcon } from '@radix-ui/react-icons';
import { Button } from '@usertour-packages/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@usertour-packages/dropdown-menu';
import { Delete2Icon, EditIcon } from '@usertour-packages/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TeamMember } from '@usertour/types';
import { TeamMemberLockState } from '@usertour/types';
import { CancelInviteDialog } from './member-cancel-dialog';
import { useAppContext } from '@/contexts/app-context';
import { useMemberContext } from '@/contexts/member-context';
import { MemberChangeRoleDialog } from './member-change-role-dialog';
import { MemberRemoveDialog } from './member-remove-dialog';
import { MemberUnlockDialog } from './member-unlock-dialog';
import { LockOpenIcon } from 'lucide-react';
import { canManageMember } from '@/utils/roles';

type MemberListActionProps = {
  data: TeamMember;
};

export const MemberListAction = (props: MemberListActionProps) => {
  const { data } = props;
  const [open, setOpen] = useState(false);
  const { project } = useAppContext();
  const { refetch } = useMemberContext();
  const { t } = useTranslation();
  const [openChangeRoleDialog, setOpenChangeRoleDialog] = useState(false);
  const [openRemoveDialog, setOpenRemoveDialog] = useState(false);
  const [openUnlockDialog, setOpenUnlockDialog] = useState(false);
  const isLocked = !!data.lockState && data.lockState !== TeamMemberLockState.NONE;
  // Only a Super Admin acts on a Super Admin (member or invite); the server enforces it too.
  const canManage = canManageMember(project?.role, data.role);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            title={canManage ? t('common.moreActions') : t('settings.team.superAdminProtected')}
            variant="ghost"
            className="flex h-8 w-8 p-0 data-[state=open]:bg-muted"
            disabled={!canManage}
          >
            <span className="sr-only">{t('common.moreActions')}</span>
            <DotsHorizontalIcon className="h-4 w-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[200px]">
          {data.isInvite && (
            <DropdownMenuItem
              className="text-destructive focus:bg-destructive/10 focus:text-destructive cursor-pointer"
              onClick={() => setOpen(true)}
            >
              <Delete2Icon className="w-6" width={16} height={16} />
              <span>{t('settings.team.cancelInviteMenuItem')}</span>
            </DropdownMenuItem>
          )}
          {!data.isInvite && (
            <>
              {isLocked && (
                <DropdownMenuItem
                  className="cursor-pointer"
                  onClick={() => setOpenUnlockDialog(true)}
                >
                  <LockOpenIcon className="w-6" width={16} height={16} aria-hidden="true" />
                  {t('settings.team.unlockMenuItem')}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                className="cursor-pointer"
                onClick={() => setOpenChangeRoleDialog(true)}
              >
                <EditIcon className="w-6" width={16} height={16} />
                {t('settings.team.changeRoleMenuItem')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:bg-destructive/10 focus:text-destructive cursor-pointer"
                onClick={() => setOpenRemoveDialog(true)}
              >
                <Delete2Icon className="w-6" width={16} height={16} />
                {t('settings.team.removeMenuItem')}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <CancelInviteDialog
        projectId={project?.id as string}
        data={data}
        isOpen={open}
        onSuccess={() => {
          setOpen(false);
          refetch();
        }}
        onCancel={() => {
          setOpen(false);
        }}
      />
      <MemberChangeRoleDialog
        projectId={project?.id as string}
        isOpen={openChangeRoleDialog}
        data={data}
        onSuccess={() => {
          setOpenChangeRoleDialog(false);
          refetch();
        }}
        onCancel={() => {
          setOpenChangeRoleDialog(false);
        }}
      />
      <MemberRemoveDialog
        projectId={project?.id as string}
        isOpen={openRemoveDialog}
        data={data}
        onSuccess={() => {
          setOpenRemoveDialog(false);
          refetch();
        }}
        onCancel={() => {
          setOpenRemoveDialog(false);
        }}
      />
      <MemberUnlockDialog
        projectId={project?.id as string}
        isOpen={openUnlockDialog}
        data={data}
        onSuccess={() => {
          setOpenUnlockDialog(false);
          refetch();
        }}
        onCancel={() => {
          setOpenUnlockDialog(false);
        }}
      />
    </>
  );
};

MemberListAction.displayName = 'MemberListAction';
