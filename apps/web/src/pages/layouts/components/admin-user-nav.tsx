import { useAppContext } from '@/contexts/app-context';
import { UserAvatar } from '@/components/molecules/user-avatar';
import { useTranslation } from 'react-i18next';
import { Badge } from '@usertour-packages/badge';
import { Button } from '@usertour-packages/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@usertour-packages/dropdown-menu';
import { useActiveUserProjectMutation } from '@usertour-packages/shared-hooks';
import { useToast } from '@usertour-packages/use-toast';
import isHotkey from 'is-hotkey';
import { usePostHog } from 'posthog-js/react';
import { useNavigate } from 'react-router-dom';
import { useEvent } from 'react-use';
import { getRoleLabelKey } from '@/utils/roles';

export const AdminUserNav = () => {
  const { userInfo: user, handleLogout } = useAppContext();
  const { project, projects } = useAppContext();
  const posthog = usePostHog();
  const { invoke } = useActiveUserProjectMutation();
  const { toast } = useToast();
  const { t } = useTranslation();

  const navigate = useNavigate();
  const roleLabel = (role: string | undefined) => {
    const labelKey = getRoleLabelKey(role);
    return labelKey ? t(labelKey) : role;
  };

  const logoutHandler = async () => {
    await handleLogout();
    posthog?.capture('clicked_log_in');
    return navigate('/auth/signin');
  };

  const hotkeys = {
    'mod+u': `/project/${project?.id}/settings/account`,
    'mod+m': `/project/${project?.id}/settings/themes`,
    'mod+e': `/project/${project?.id}/settings/events`,
    'shift+mod+k': '/auth/signin',
  };
  const handleKeyEvent = (event: any) => {
    for (const key in hotkeys) {
      const path = hotkeys[key as keyof typeof hotkeys];
      if (isHotkey(key, event)) {
        if (path === '/auth/signin') {
          logoutHandler();
        } else {
          navigate(path);
        }
      }
    }
  };
  useEvent('keydown', handleKeyEvent, window, { capture: true });

  const handleActiveProject = async (projectId: string | undefined) => {
    if (user?.id && projectId) {
      try {
        await invoke(user?.id, projectId);
        // Refresh the current page after successfully switching project
        window.location.reload();
      } catch (error) {
        toast({
          variant: 'destructive',
          title: t('userNav.switchProjectFailed'),
        });
        console.error(error);
      }
    }
  };

  const activeProject = projects.find((p) => p.actived);
  const otherProjects = projects.filter((p) => !p.actived);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          title={t('userNav.userMenu')}
          aria-label={t('userNav.userMenu')}
          variant="ghost"
          className="flex p-0 text-sm rounded-full shadow-none dark:bg-transparent ring-transparent hover:bg-transparent focus:ring-0 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <UserAvatar email={user?.email || ''} name={user?.name} size="md" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56" align="end" forceMount side="right">
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col space-y-1">
            <p className="text-sm font-medium leading-none">{user?.name}</p>
            <p className="text-xs leading-none text-muted-foreground">{user?.email}</p>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => navigate(`/project/${project?.id}/settings/account`)}>
            {t('settings.nav.sections.account')}
            <DropdownMenuShortcut>⌘U</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => navigate(`/project/${project?.id}/settings/themes`)}>
            {t('settings.nav.sections.themes')}
            <DropdownMenuShortcut>⌘M</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => navigate(`/project/${project?.id}/settings/events`)}>
            {t('settings.nav.sections.events')}
            <DropdownMenuShortcut>⌘E</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => navigate(`/project/${project?.id}/settings/environments`)}
          >
            {t('settings.nav.sections.environments')}
          </DropdownMenuItem>
          {/* <DropdownMenuSeparator />
          <DropdownMenuLabel className="font-normal">My Organizations</DropdownMenuLabel> */}
          <DropdownMenuSeparator />
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>{t('userNav.myProjects')}</DropdownMenuSubTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent className="w-56">
                <DropdownMenuLabel className="text-xs	">
                  {t('userNav.currentProject')}
                </DropdownMenuLabel>
                {activeProject && (
                  <DropdownMenuItem
                    key={activeProject.id}
                    className="flex items-center justify-between cursor-pointer "
                    onClick={() => handleActiveProject(activeProject.id)}
                  >
                    <span className="truncate max-w-[120px]">{activeProject.name}</span>{' '}
                    {<Badge variant={'outline'}>{roleLabel(activeProject.role)}</Badge>}
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                {otherProjects.length > 0 && (
                  <>
                    <DropdownMenuLabel className="text-xs">
                      {t('userNav.otherProjects')}
                    </DropdownMenuLabel>
                    {otherProjects.map((p) => (
                      <DropdownMenuItem
                        key={p.id}
                        className="flex items-center justify-between cursor-pointer "
                        onClick={() => handleActiveProject(p.id)}
                      >
                        <span className="truncate max-w-[120px]">{p.name}</span>{' '}
                        {<Badge variant={'outline'}>{roleLabel(p.role)}</Badge>}
                      </DropdownMenuItem>
                    ))}
                  </>
                )}
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={logoutHandler}>
          {t('userNav.logout')}
          <DropdownMenuShortcut>⇧⌘K</DropdownMenuShortcut>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

AdminUserNav.displayName = 'AdminUserNav';
