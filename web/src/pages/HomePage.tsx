import { Alert, Button, Code, Group, Skeleton, Stack, Text } from '@mantine/core';
import { IconAlertTriangle, IconArrowBackUp, IconArrowRight, IconFolderOff, IconPlayerPlay, IconPlus, IconSettings } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { formatFileIssue, type PortalProject } from '../../../shared/api';
import { attentionCount, useMyProjects } from '../components/Shell';
import { CountBadge, EmptyState, ModalityTile, Page, PageHeader, RoleTag, Section } from '../components/ui';
import { rolePath, statusColor } from '../labels';
import { useSession } from '../session';
import { setupState, viewPath } from '../views';

interface Next {
  label: string;
  to: string;
  icon: ReactNode;
  /** The filled button: something is waiting for me here. */
  primary: boolean;
}

/** The one thing to do next in a project, as a button. */
function nextStep(project: PortalProject): Next {
  const todo = project.todo;
  const home = rolePath(project.id, project.role);
  if (todo.role === 'worker') {
    if (todo.next === null) return { label: 'Open', to: home, icon: <IconArrowRight size={16} />, primary: false };
    const fix = todo.returned > 0;
    return {
      label: fix ? 'Fix returned' : 'Start labeling',
      to: `/p/${project.id}/work/tasks/${todo.next}`,
      icon: fix ? <IconArrowBackUp size={16} /> : <IconPlayerPlay size={16} />,
      primary: true,
    };
  }
  if (todo.role === 'reviewer') {
    if (todo.next === null) return { label: 'Open', to: home, icon: <IconArrowRight size={16} />, primary: false };
    return { label: 'Start reviewing', to: `/p/${project.id}/review/tasks/${todo.next}`, icon: <IconPlayerPlay size={16} />, primary: true };
  }
  if (!setupState(todo).complete) {
    return { label: 'Set up', to: viewPath(project.id, 'admin', 'setup'), icon: <IconSettings size={16} />, primary: true };
  }
  return { label: 'Progress', to: viewPath(project.id, 'admin', 'progress'), icon: <IconArrowRight size={16} />, primary: false };
}

/** What waits in a project, as counts; for an admin, the share of tasks passed. */
function Summary({ project }: { project: PortalProject }) {
  const todo = project.todo;
  if (todo.role === 'worker') {
    return (
      <Group gap={6} wrap="nowrap">
        {todo.returned > 0 && <CountChip count={todo.returned} label="returned" attention />}
        {todo.toDo > 0 && <CountChip count={todo.toDo} label="to do" />}
      </Group>
    );
  }
  if (todo.role === 'reviewer') return todo.waiting > 0 ? <CountChip count={todo.waiting} label="to review" /> : null;
  if (!todo.total) return null;
  return (
    <Stack gap={6} className="project-progress">
      <Text size="xs" c="dimmed" className="tnum" ta="right">
        {todo.passed} / {todo.total} passed
      </Text>
      <div className="progress-track" aria-hidden>
        <div style={{ width: `${(todo.passed / todo.total) * 100}%`, background: statusColor('passed') }} />
      </div>
    </Stack>
  );
}

function CountChip({ count, label, attention = false }: { count: number; label: string; attention?: boolean }) {
  return (
    <Group gap={6} wrap="nowrap">
      <CountBadge count={count} tone={attention ? 'attention' : undefined} />
      <Text size="sm" c={attention ? 'red.7' : undefined} fw={500}>
        {label}
      </Text>
    </Group>
  );
}

function ProjectRow({ project }: { project: PortalProject }) {
  const navigate = useNavigate();
  const next = nextStep(project);
  const open = () => navigate(rolePath(project.id, project.role));
  return (
    <div
      className="project-row"
      role="link"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && open()}
      data-testid={`project-${project.id}`}
    >
      <ModalityTile modality={project.modality} />
      <Group gap="xs" wrap="nowrap" className="project-name">
        <Text fw={600} size="md" truncate>
          {project.name}
        </Text>
        <RoleTag role={project.role} />
      </Group>
      <div data-testid={`todo-${project.id}`} className="project-todo">
        <Summary project={project} />
      </div>
      <Button
        component={Link}
        to={next.to}
        onClick={(e) => e.stopPropagation()}
        variant={next.primary ? 'filled' : 'default'}
        size="sm"
        leftSection={next.icon}
        w={156}
        className="project-next"
        data-testid={`next-${project.id}`}
      >
        {next.label}
      </Button>
    </div>
  );
}

/** Home: every project I am in, the ones waiting for me first, each with its next step. */
export function HomePage() {
  const { user, failures } = useSession();
  const { data, error } = useMyProjects();
  const canCreate = data?.projects.some((p) => p.role === 'admin') ?? false;
  const projects = [...(data?.projects ?? [])].sort(
    (a, b) => Number(nextStep(b).primary) - Number(nextStep(a).primary) || attentionCount(b) - attentionCount(a) || a.name.localeCompare(b.name),
  );

  return (
    <Page>
      <PageHeader
        title={`Welcome back, ${user?.name.split(' ')[0] ?? ''}`}
        actions={
          canCreate && (
            <Button component={Link} to="/new" variant="default" leftSection={<IconPlus size={16} />} data-testid="new-project">
              New project
            </Button>
          )
        }
      />

      {failures.length > 0 && (
        <Alert color="orange" variant="light" icon={<IconAlertTriangle size={16} />} title="Some projects were not loaded" mb="lg" data-testid="load-failures">
          <Stack gap={6}>
            {failures.flatMap((f) =>
              f.issues.map((issue, i) => (
                <Code key={`${f.projectId}-${i}`} block>
                  {formatFileIssue(issue)}
                </Code>
              )),
            )}
            <Text size="sm">Fix the file and restart the server.</Text>
          </Stack>
        </Alert>
      )}

      {error && (
        <Alert color="red" variant="light" mb="lg">
          {error.message}
        </Alert>
      )}

      <Section title="Projects" flush testId="project-list">
        {!data && !error ? (
          <Stack gap={0}>
            {[0, 1, 2].map((i) => (
              <Group key={i} p="md" gap="md" wrap="nowrap">
                <Skeleton height={40} width={40} radius="md" />
                <Skeleton height={14} width="35%" radius="sm" />
              </Group>
            ))}
          </Stack>
        ) : projects.length === 0 ? (
          <EmptyState icon={IconFolderOff} title="No projects yet" compact testId="no-projects" />
        ) : (
          projects.map((p) => <ProjectRow key={p.id} project={p} />)
        )}
      </Section>
    </Page>
  );
}
