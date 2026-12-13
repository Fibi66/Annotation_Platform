import { ActionIcon, AppShell, Avatar, Burger, Group, Menu, NavLink, ScrollArea, Skeleton, Stack, Text, Tooltip, UnstyledButton } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconCheck, IconChevronDown, IconHome2, IconLogout, IconPlus } from '@tabler/icons-react';
import { createContext, Fragment, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import type { PortalProject, PortalResponse } from '../../../shared/api';
import { useApi, type ApiState } from '../api';
import { initials, modalityIcon, rolePath } from '../labels';
import { projectViews, viewPath } from '../views';
import { useConfirmLeave } from '../leave-guard';
import { useSession } from '../session';
import { CountBadge, Logo, PRODUCT_NAME } from './ui';

export interface Crumb {
  label: string;
  to?: string;
}

interface ShellControls {
  setCrumbs: (crumbs: Crumb[]) => void;
  projects: ApiState<PortalResponse>;
}

const ShellContext = createContext<ShellControls | null>(null);

function useShell(): ShellControls {
  const value = useContext(ShellContext);
  if (!value) throw new Error('Shell hooks must be used inside Shell');
  return value;
}

/** Show these breadcrumbs in the top bar while the calling page is open. */
export function useCrumbs(crumbs: Crumb[]): void {
  const { setCrumbs } = useShell();
  const key = JSON.stringify(crumbs);
  useEffect(() => {
    setCrumbs(JSON.parse(key) as Crumb[]);
    return () => setCrumbs([]);
  }, [key, setCrumbs]);
}

/** My projects with what waits for me in each, shared by the sidebar and the home page. */
export function useMyProjects(): ApiState<PortalResponse> {
  return useShell().projects;
}

/** What needs me in a project, as one number for the sidebar. */
export function attentionCount(project: PortalProject): number {
  const todo = project.todo;
  if (todo.role === 'worker') return todo.toDo + todo.returned;
  if (todo.role === 'reviewer') return todo.waiting;
  return 0;
}

function UserMenu() {
  const { user, signOut } = useSession();
  const confirmLeave = useConfirmLeave();
  if (!user) return null;

  // Signed out, the pages behind sign-in send the user to /login.
  const leave = async () => {
    if (await confirmLeave()) await signOut();
  };

  return (
    <Menu position="bottom-end" width={260} offset={6}>
      <Menu.Target>
        <UnstyledButton className="user-button" data-testid="user-menu" aria-label={`Account: ${user.name}`}>
          <Avatar size={28} radius="xl" color="ink" variant="filled">
            {initials(user.name)}
          </Avatar>
          <Text size="sm" fw={500} visibleFrom="sm">
            {user.name}
          </Text>
          <IconChevronDown size={14} stroke={2} color="var(--mute)" />
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        <Group gap="sm" px="sm" py={10} wrap="nowrap">
          <Avatar size={36} radius="xl" color="ink" variant="filled">
            {initials(user.name)}
          </Avatar>
          <div style={{ minWidth: 0 }}>
            <Text size="sm" fw={600} truncate>
              {user.name}
            </Text>
            <Text size="xs" c="dimmed" truncate data-testid="user-email">
              {user.email}
            </Text>
          </div>
        </Group>
        <Menu.Divider />
        <Menu.Item component={Link} to="/" leftSection={<IconHome2 size={16} stroke={1.75} />}>
          Home
        </Menu.Item>
        <Menu.Item onClick={() => void leave()} leftSection={<IconLogout size={16} stroke={1.75} />} data-testid="sign-out">
          Sign out
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

function Crumbs({ crumbs }: { crumbs: Crumb[] }) {
  if (!crumbs.length) return null;
  return (
    <nav className="crumbs" aria-label="Breadcrumb">
      {crumbs.map((crumb, i) => (
        <Fragment key={i}>
          <span className="crumb-sep" aria-hidden>
            /
          </span>
          {crumb.to && i < crumbs.length - 1 ? (
            <Link to={crumb.to}>{crumb.label}</Link>
          ) : (
            <span className="current" aria-current={i === crumbs.length - 1 ? 'page' : undefined}>
              {crumb.label}
            </span>
          )}
        </Fragment>
      ))}
    </nav>
  );
}

function ProjectNav({ project, onNavigate }: { project: PortalProject; onNavigate: () => void }) {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const inside = pathname.startsWith(`/p/${project.id}/`);
  const Glyph = modalityIcon(project.modality);
  const count = attentionCount(project);
  const returned = project.todo.role === 'worker' && project.todo.returned > 0;
  const current = pathname.includes('/admin/tasks/') ? 'tasks' : params.get('view');

  return (
    <>
      <NavLink
        component={Link}
        to={rolePath(project.id, project.role)}
        onClick={onNavigate}
        className={inside ? 'nav-link nav-open' : 'nav-link'}
        label={project.name}
        leftSection={<Glyph size={16} stroke={1.75} />}
        rightSection={!inside && count > 0 ? <CountBadge count={count} tone={returned ? 'attention' : undefined} /> : null}
        data-testid={`nav-${project.id}`}
      />
      {inside && (
        <div className="nav-sub" data-testid={`nav-views-${project.id}`}>
          {projectViews(project).map((link) => (
            <NavLink
              key={link.view}
              component={Link}
              to={viewPath(project.id, project.role, link.view)}
              onClick={onNavigate}
              className="nav-link"
              label={link.label}
              leftSection={<link.icon size={15} stroke={1.75} />}
              rightSection={
                link.count ? (
                  <CountBadge count={link.count} tone={link.attention ? 'attention' : undefined} />
                ) : link.done ? (
                  <IconCheck size={14} stroke={2.25} color="var(--mantine-color-green-7)" aria-label="Done" />
                ) : null
              }
              active={current === link.view}
              data-testid={`nav-view-${link.view}`}
            />
          ))}
        </div>
      )}
    </>
  );
}

/**
 * The frame of every signed-in page: the top bar (product, breadcrumbs, account
 * menu) and the sidebar (home, my projects and the lists in the open one).
 */
export function Shell({ children }: { children: ReactNode }) {
  const [opened, { toggle, close }] = useDisclosure(false);
  const [crumbs, setCrumbs] = useState<Crumb[]>([]);
  const { pathname } = useLocation();
  const projects = useApi<PortalResponse>('/api/portal');
  const { reload } = projects;

  // The counts in the sidebar change as tasks move: look again on every page change.
  const [seenPath, setSeenPath] = useState(pathname);
  useEffect(() => {
    if (pathname === seenPath) return;
    setSeenPath(pathname);
    reload();
  }, [pathname, seenPath, reload]);

  const controls = useMemo(() => ({ setCrumbs, projects }), [projects]);
  const list = projects.data?.projects;

  return (
    <ShellContext.Provider value={controls}>
      <AppShell
        header={{ height: 56 }}
        navbar={{ width: 248, breakpoint: 'sm', collapsed: { mobile: !opened } }}
        padding={0}
      >
        <AppShell.Header className="app-header">
          <Group h="100%" px="md" justify="space-between" wrap="nowrap" gap="md">
            <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
              <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label="Open navigation" />
              <Link to="/" className="brand" aria-label={`${PRODUCT_NAME} home`}>
                <Logo size={22} />
                <span className="wordmark-name" style={{ fontSize: 16 }}>
                  {PRODUCT_NAME}
                </span>
              </Link>
              <Crumbs crumbs={crumbs} />
            </Group>
            <UserMenu />
          </Group>
        </AppShell.Header>

        <AppShell.Navbar className="app-navbar">
          <AppShell.Section>
            <NavLink
              component={Link}
              to="/"
              onClick={close}
              className="nav-link"
              label="Home"
              leftSection={<IconHome2 size={16} stroke={1.75} />}
              active={pathname === '/'}
              data-testid="nav-home"
            />
          </AppShell.Section>
          <div className="nav-label">
            Projects
            {list?.some((p) => p.role === 'admin') && (
              <Tooltip label="New project" position="right">
                <ActionIcon
                  component={Link}
                  to="/new"
                  onClick={close}
                  variant="subtle"
                  color="gray"
                  size="sm"
                  aria-label="New project"
                  data-testid="nav-new-project"
                  className={pathname === '/new' ? 'nav-new active' : 'nav-new'}
                >
                  <IconPlus size={14} stroke={2} />
                </ActionIcon>
              </Tooltip>
            )}
          </div>
          <AppShell.Section grow component={ScrollArea} scrollbarSize={6}>
            {!list && !projects.error && (
              <Stack gap={8} px={10} py={6}>
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} height={14} radius="sm" width={`${80 - i * 12}%`} />
                ))}
              </Stack>
            )}
            {list?.length === 0 && (
              <Text size="sm" c="dimmed" px={10}>
                No projects yet.
              </Text>
            )}
            {list?.map((p) => <ProjectNav key={p.id} project={p} onNavigate={close} />)}
          </AppShell.Section>
        </AppShell.Navbar>

        <AppShell.Main>{children}</AppShell.Main>
      </AppShell>
    </ShellContext.Provider>
  );
}
