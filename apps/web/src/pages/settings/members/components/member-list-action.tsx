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
import { TeamMemberLockState, TeamMemberRole } from '@usertour/types';
import { CancelInviteDialog } from './member-cancel-dialog';
import { useAppContext } from '@/contexts/app-context';
import { useMemberContext } from '@/contexts/member-context';
import { MemberChangeRoleDialog } from './member-change-role-dialog';
import { MemberRemoveDialog } from './member-remove-dialog';
import { TransferOwnerDialog } from './member-transfer-owner-dialog';
import { MemberUnlockDialog } from './member-unlock-dialog';
import { ArrowLeftRightIcon, LockOpenIcon } from 'lucide-react';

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
  const [openTransferOwnerDialog, setOpenTransferOwnerDialog] = useState(false);
  const [openUnlockDialog, setOpenUnlockDialog] = useState(false);
  const isLocked = !!data.lockState && data.lockState !== TeamMemberLockState.NONE;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            title={t('common.moreActions')}
            variant="ghost"
            className="flex h-8 w-8 p-0 data-[state=open]:bg-muted"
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
                disabled={data.role === TeamMemberRole.OWNER}
                onClick={() => setOpenChangeRoleDialog(true)}
              >
                <EditIcon className="w-6" width={16} height={16} />
                {t('settings.team.changeRoleMenuItem')}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="cursor-pointer"
                disabled={data.role === TeamMemberRole.OWNER}
                onClick={() => setOpenTransferOwnerDialog(true)}
              >
                <ArrowLeftRightIcon className="w-6" width={16} height={16} />
                {t('settings.team.transferOwnerMenuItem')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:bg-destructive/10 focus:text-destructive cursor-pointer"
                disabled={data.role === TeamMemberRole.OWNER}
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
      <TransferOwnerDialog
        projectId={project?.id as string}
        isOpen={openTransferOwnerDialog}
        data={data}
        onSuccess={() => {
          setOpenTransferOwnerDialog(false);
          window.location.reload();
        }}
        onCancel={() => {
          setOpenTransferOwnerDialog(false);
        }}
      />
    </>
  );
};

MemberListAction.displayName = 'MemberListAction';
