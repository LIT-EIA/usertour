'use client';

import AdminSidebarFooter from '@/components/molecules/admin-sidebar-footer';
import {
  AdminSidebarBodyItemTemplate,
  AdminSidebarBodyTemplate,
  AdminSidebarBodyTitleTemplate,
  AdminSidebarContainerTemplate,
  AdminSidebarHeaderTemplate,
} from '@/components/templates/admin-sidebar-template';
import { useAppContext } from '@/contexts/app-context';
import {
  ColorIcon,
  BoxIcon,
  AttributeIcon,
  TeamIcon,
  AccountIcon,
  FlashlightIcon,
  BankCardIcon,
  ProjectIcon,
  // PlugIcon,
  KeyIcon,
} from '@usertour-packages/icons';
import { MEMBER_ROLES, TENANT_ADMIN_ROLES } from '@/utils/roles';
import { TeamMemberRole } from '@usertour/types';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

// Constants
const ALL_ROLES = MEMBER_ROLES;
// Tenant settings (team, API, billing...): tenant Admins and Super Admins
const ADMIN_ROLES = TENANT_ADMIN_ROLES;
// Tenant management (name, license, tenant list): Super Admins only
const SUPER_ADMIN_ROLES = [TeamMemberRole.SUPER_ADMIN] as const;
const ICON_CLASS_NAME = 'w-4 h-4';

enum Mode {
  CLOUD = 'cloud',
  SELF_HOSTED = 'self-hosted',
}

// Types
enum SidebarNavItemType {
  GENERAL = 'general',
  DEVELOPER = 'developer',
}

interface SidebarNavItem {
  title: string;
  href: string;
  role: readonly TeamMemberRole[];
  type: SidebarNavItemType;
  icon: React.ReactNode;
  mode: readonly Mode[];
}

// Components
interface NavItemProps {
  item: SidebarNavItem;
  isActive: boolean;
  onClick: () => void;
}

const NavItem = ({ item, isActive, onClick }: NavItemProps) => {
  const { t } = useTranslation();
  return (
    <AdminSidebarBodyItemTemplate
      onClick={onClick}
      variant={isActive ? 'secondary' : 'ghost'}
      className={`w-full justify-start gap-1 ${
        isActive ? 'bg-gray-200/40 dark:bg-secondary/60' : ''
      }`}
    >
      {item.icon}
      {t(item.title)}
    </AdminSidebarBodyItemTemplate>
  );
};

interface NavSectionProps {
  title: string;
  items: SidebarNavItem[];
  currentPath: string;
  onNavigate: (href: string) => void;
}

const NavSection = ({ title, items, currentPath, onNavigate }: NavSectionProps) => {
  const { t } = useTranslation();
  if (items.length === 0) {
    return null;
  }

  return (
    <>
      <AdminSidebarBodyTitleTemplate>{t(title)}</AdminSidebarBodyTitleTemplate>
      {items.map((item) => (
        <NavItem
          key={item.href}
          item={item}
          isActive={currentPath.startsWith(item.href)}
          onClick={() => onNavigate(item.href)}
        />
      ))}
    </>
  );
};

// Data
const sidebarNavItems: readonly SidebarNavItem[] = [
  {
    title: 'settings.nav.sections.tenants',
    href: '/settings/tenants',
    role: SUPER_ADMIN_ROLES,
    type: SidebarNavItemType.GENERAL,
    icon: <ProjectIcon className={ICON_CLASS_NAME} />,
    mode: [Mode.CLOUD, Mode.SELF_HOSTED],
  },
  {
    title: 'settings.nav.sections.themes',
    href: '/settings/themes',
    role: ALL_ROLES,
    type: SidebarNavItemType.GENERAL,
    icon: <ColorIcon className={ICON_CLASS_NAME} />,
    mode: [Mode.CLOUD, Mode.SELF_HOSTED],
  },
  {
    title: 'settings.nav.sections.environments',
    href: '/settings/environments',
    role: ALL_ROLES,
    type: SidebarNavItemType.GENERAL,
    icon: <BoxIcon className={ICON_CLASS_NAME} />,
    mode: [Mode.CLOUD, Mode.SELF_HOSTED],
  },
  {
    title: 'settings.nav.sections.attributes',
    href: '/settings/attributes',
    role: ALL_ROLES,
    type: SidebarNavItemType.GENERAL,
    icon: <AttributeIcon className={ICON_CLASS_NAME} />,
    mode: [Mode.CLOUD, Mode.SELF_HOSTED],
  },
  {
    title: 'settings.nav.sections.events',
    href: '/settings/events',
    role: ALL_ROLES,
    type: SidebarNavItemType.GENERAL,
    icon: <FlashlightIcon className={ICON_CLASS_NAME} />,
    mode: [Mode.CLOUD, Mode.SELF_HOSTED],
  },
  {
    title: 'settings.nav.sections.team',
    href: '/settings/team',
    role: ADMIN_ROLES,
    type: SidebarNavItemType.GENERAL,
    icon: <TeamIcon className={ICON_CLASS_NAME} />,
    mode: [Mode.CLOUD, Mode.SELF_HOSTED],
  },
  {
    title: 'settings.nav.sections.billing',
    href: '/settings/billing',
    role: SUPER_ADMIN_ROLES,
    type: SidebarNavItemType.GENERAL,
    icon: <BankCardIcon className={ICON_CLASS_NAME} />,
    mode: [Mode.CLOUD],
  },
  {
    title: 'settings.nav.sections.subscription',
    href: '/settings/subscription',
    role: SUPER_ADMIN_ROLES,
    type: SidebarNavItemType.GENERAL,
    icon: <BankCardIcon className={ICON_CLASS_NAME} />,
    mode: [Mode.SELF_HOSTED],
  },
  {
    title: 'settings.nav.sections.account',
    href: '/settings/account',
    role: ALL_ROLES,
    type: SidebarNavItemType.GENERAL,
    icon: <AccountIcon className={ICON_CLASS_NAME} />,
    mode: [Mode.CLOUD, Mode.SELF_HOSTED],
  },
  {
    title: 'settings.nav.sections.api',
    href: '/settings/api',
    role: ADMIN_ROLES,
    type: SidebarNavItemType.DEVELOPER,
    icon: <KeyIcon className={ICON_CLASS_NAME} />,
    mode: [Mode.CLOUD, Mode.SELF_HOSTED],
  },
  // {
  //   title: 'Integrations',
  //   href: '/settings/integrations',
  //   role: OWNER_ROLES,
  //   type: SidebarNavItemType.DEVELOPER,
  //   icon: <PlugIcon className={ICON_CLASS_NAME} />,
  // },
  // {
  //   title: 'Webhooks',
  //   href: '/settings/webhooks',
  //   role: ADMIN_ROLES,
  //   type: SidebarNavItemType.DEVELOPER,
  //   icon: <Webhook className={ICON_CLASS_NAME} />,
  // },
] as const;

export const SettingsSidebarNav = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { project, globalConfig } = useAppContext();

  const isSelfHosted = globalConfig?.isSelfHostedMode;

  const filteredItems = sidebarNavItems
    .map((item) => ({
      ...item,
      href: `/project/${project?.id}${item.href}`,
    }))
    .filter((item) => {
      const projectRole = project?.role;
      return projectRole && item.role.includes(projectRole as TeamMemberRole);
    });

  const generalItems = filteredItems.filter(
    (item) =>
      item.type === SidebarNavItemType.GENERAL &&
      item.mode.includes(isSelfHosted ? Mode.SELF_HOSTED : Mode.CLOUD),
  );
  const developerItems = filteredItems.filter((item) => item.type === SidebarNavItemType.DEVELOPER);

  const handleNavigate = (href: string) => {
    navigate(href);
  };

  return (
    <AdminSidebarContainerTemplate heading={t('settings.nav.heading')}>
      <AdminSidebarHeaderTemplate>
        <p aria-hidden="true" className="text-lg font-semibold">
          {t('settings.nav.heading')}
        </p>
      </AdminSidebarHeaderTemplate>
      <AdminSidebarBodyTemplate>
        <NavSection
          title="settings.nav.general"
          items={generalItems}
          currentPath={location.pathname}
          onNavigate={handleNavigate}
        />
        <div className="h-2" />
        <NavSection
          title="settings.nav.developer"
          items={developerItems}
          currentPath={location.pathname}
          onNavigate={handleNavigate}
        />
      </AdminSidebarBodyTemplate>
      <AdminSidebarFooter />
    </AdminSidebarContainerTemplate>
  );
};

SettingsSidebarNav.displayName = 'SettingsSidebarNav';
