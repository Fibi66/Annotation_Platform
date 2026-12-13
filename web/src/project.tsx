import { Button } from '@mantine/core';
import { IconArrowRight, IconLock, IconSearch } from '@tabler/icons-react';
import { createContext, useContext, type ReactNode } from 'react';
import { Link, Outlet, useLocation, useParams, useSearchParams } from 'react-router';
import { modalityOf, type ProjectResponse, type Role } from '../../shared/api';
import { useApi } from './api';
import { useCrumbs, type Crumb } from './components/Shell';
import { EmptyState, ModalityTile, Page, PageHeader, PageSkeleton, RoleTag } from './components/ui';
import { roleLabel, rolePath } from './labels';
import { viewLabel } from './views';

const ProjectContext = createContext<ProjectResponse | null>(null);

export function useProject(): ProjectResponse {
  const value = useContext(ProjectContext);
  if (!value) throw new Error('useProject must be used inside ProjectLayout');
  return value;
}

/** Breadcrumbs for a page inside a project: the project, then the view or the task. */
function projectCrumbs(data: ProjectResponse | undefined, pid: string, pathname: string, view: string | null): Crumb[] {
  if (!data) return [];
  const crumbs: Crumb[] = [{ label: data.project.definition.name, to: rolePath(pid, data.role) }];
  const task = /\/tasks\/(\d+)$/.exec(pathname)?.[1];
  const label = view ? viewLabel(view) : undefined;
  if (task) crumbs.push({ label: `Task #${task}` });
  else if (label) crumbs.push({ label });
  return crumbs;
}

/** Frame for every page inside a project: loads the definition, my role and the members. */
export function ProjectLayout() {
  const { pid = '' } = useParams();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const { data, error, loading } = useApi<ProjectResponse>(`/api/projects/${pid}`);
  useCrumbs(projectCrumbs(data?.project.id === pid ? data : undefined, pid, pathname, params.get('view')));

  if (error) {
    const missing = error.status === 404;
    return (
      <Page>
        <EmptyState
          icon={missing ? IconSearch : IconLock}
          title={missing ? 'Project not found' : 'You are not a member of this project'}
          actions={
            <Button component={Link} to="/" variant="default">
              Back to home
            </Button>
          }
          testId="project-error"
        />
      </Page>
    );
  }
  if ((loading && !data) || !data || data.project.id !== pid) return <PageSkeleton />;

  return (
    <ProjectContext.Provider value={data}>
      <Outlet />
    </ProjectContext.Provider>
  );
}

/** Pages check the role only for convenience; the server enforces it on every request. */
export function RoleGate({ role, children }: { role: Role; children: ReactNode }) {
  const { project, role: mine } = useProject();
  if (mine !== role) {
    return (
      <Page>
        <EmptyState
          icon={IconLock}
          title={`This page is for ${roleLabel(role).toLowerCase()}s`}
          actions={
            <Button component={Link} to={rolePath(project.id, mine)} rightSection={<IconArrowRight size={16} />}>
              Open as {roleLabel(mine).toLowerCase()}
            </Button>
          }
          testId="role-gate"
        />
      </Page>
    );
  }
  return <>{children}</>;
}

/** The title row of a project's list pages: modality, name, my role, description, and the page's actions. */
export function ProjectHeader({ actions, description }: { actions?: ReactNode; description?: ReactNode }) {
  const { project, role } = useProject();
  return (
    <PageHeader
      icon={<ModalityTile modality={modalityOf(project.definition)} size={44} />}
      title={project.definition.name}
      tags={<RoleTag role={role} testId="my-role" />}
      description={description ?? project.definition.description}
      actions={actions}
    />
  );
}
