import { useEnvironmentListContext } from '@/contexts/environment-list-context';
import { Environment } from '@usertour/types';
import { DotsHorizontalIcon } from '@radix-ui/react-icons';
import { Button } from '@usertour-packages/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@usertour-packages/dropdown-menu';
import { Delete2Icon, EditIcon, SettingsIcon } from '@usertour-packages/icons';
import { GlobeIcon } from '@radix-ui/react-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EnvironmentDeleteForm } from './environment-delete-form';
import { EnvironmentEditForm } from './environment-edit-form';
import { EnvironmentLauncherFocusForm } from './environment-launcher-focus-form';
import { EnvironmentAllowedUrlsForm } from './environment-allowed-urls-form';
import { useAppContext } from '@/contexts/app-context';
type EnvironmentListActionProps = {
  environment: Environment;
};
export const EnvironmentListAction = (props: EnvironmentListActionProps) => {
  const { environment } = props;
  const [open, setOpen] = useState(false);
  const [openDeleteDialog, setOpenDeleteDialog] = useState(false);
  const [openLauncherFocus, setOpenLauncherFocus] = useState(false);
  const [openAllowedUrls, setOpenAllowedUrls] = useState(false);
  const { refetch } = useEnvironmentListContext();
  // Launcher focus and allowed URLs: tenant Admins and Super Admins, like the server mutations
  const { isViewOnly, isTenantAdmin } = useAppContext();
  const { t } = useTranslation();
  const handleOpen = () => {
    setOpen(true);
  };
  const handleOnClose = () => {
    setOpen(false);
    refetch();
  };
  const handleLauncherFocusClose = () => {
    setOpenLauncherFocus(false);
    refetch();
  };
  const handleAllowedUrlsClose = () => {
    setOpenAllowedUrls(false);
    refetch();
  };
  const handleDeleteOpen = () => {
    setOpenDeleteDialog(true);
  };
  const handleDeleteClose = () => {
    setOpenDeleteDialog(false);
    refetch();
  };
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            title={t('common.moreActions')}
            variant="ghost"
            className="flex h-8 w-8 p-0 data-[state=open]:bg-muted"
            disabled={isViewOnly}
          >
            <span className="sr-only">{t('common.moreActions')}</span>
            <DotsHorizontalIcon className="h-4 w-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-[200px]">
          <DropdownMenuItem onClick={handleOpen}>
            <EditIcon className="w-6" width={12} height={12} />
            {t('settings.environments.renameMenuItem')}
          </DropdownMenuItem>
          {isTenantAdmin && (
            <DropdownMenuItem onClick={() => setOpenAllowedUrls(true)}>
              <GlobeIcon className="w-6" width={12} height={12} aria-hidden="true" />
              {t('settings.environments.allowedUrls.menuItem')}
            </DropdownMenuItem>
          )}
          {isTenantAdmin && (
            <DropdownMenuItem onClick={() => setOpenLauncherFocus(true)}>
              <SettingsIcon className="w-6" width={12} height={12} />
              {t('settings.environments.launcherFocus.menuItem')}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={handleDeleteOpen}
            className="text-destructive focus:bg-destructive/10 focus:text-destructive"
          >
            <Delete2Icon className="w-4 h-4 mr-2" />
            {t('settings.environments.deleteMenuItem')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <EnvironmentEditForm environment={environment} isOpen={open} onClose={handleOnClose} />
      {isTenantAdmin && (
        <EnvironmentAllowedUrlsForm
          environment={environment}
          isOpen={openAllowedUrls}
          onClose={handleAllowedUrlsClose}
        />
      )}
      {isTenantAdmin && (
        <EnvironmentLauncherFocusForm
          environment={environment}
          isOpen={openLauncherFocus}
          onClose={handleLauncherFocusClose}
        />
      )}
      <EnvironmentDeleteForm
        data={environment}
        open={openDeleteDialog}
        onOpenChange={setOpenDeleteDialog}
        onSubmit={handleDeleteClose}
      />
    </>
  );
};

EnvironmentListAction.displayName = 'EnvironmentListAction';
