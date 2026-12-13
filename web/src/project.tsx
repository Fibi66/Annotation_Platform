import { Alert, Anchor, Badge, Breadcrumbs, Button, Center, Container, Group, Loader, Stack, Text, Title } from '@mantine/core';
import { createContext, useContext, type ReactNode } from 'react';
import { Link, Outlet, useParams } from 'react-router';
import type { ProjectResponse, Role } from '../../shared/api';
import { useApi } from './api';
import { roleColor, roleLabel, rolePath } from './labels';

const ProjectContext = createContext<ProjectResponse | null>(null);

export function useProject(): ProjectResponse {
  const value = useContext(ProjectContext);
  if (!value) throw new Error('useProject must be used inside ProjectLayout');
  return value;
}

/** Frame for every page inside a project: loads the definition and shows the project name and my role. */
export function ProjectLayout() {
  const { pid } = useParams();
  const { data, error, loading } = useApi<ProjectResponse>(`/api/projects/${pid}`);

  if (loading && !data) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    );
  }
  if (error || !data) {
    return (
      <Container size="sm" py="xl">
        <Alert color="red" title={error?.status === 404 ? 'Project not found' : 'You cannot open this project'}>
          <Stack gap="sm" align="flex-start">
            <Text size="sm">{error?.message}</Text>
            <Button component={Link} to="/" variant="light" size="xs">
              Back to my projects
            </Button>
          </Stack>
        </Alert>
      </Container>
    );
  }

  return (
    <ProjectContext.Provider value={data}>
      <Stack gap="md">
        <Group justify="space-between" align="flex-end">
          <div>
            <Breadcrumbs separator="/" mb={4}>
              <Anchor component={Link} to="/" size="sm">
                My projects
              </Anchor>
              <Text size="sm" c="dimmed">
                {data.project.definition.name}
              </Text>
            </Breadcrumbs>
            <Group gap="sm">
              <Title order={2}>{data.project.definition.name}</Title>
              <Badge color={roleColor(data.role)} data-testid="my-role">
                {roleLabel(data.role)}
              </Badge>
            </Group>
          </div>
        </Group>
        <Outlet />
      </Stack>
    </ProjectContext.Provider>
  );
}

/** Pages check the role only for convenience; the server enforces it on every request. */
export function RoleGate({ role, children }: { role: Role; children: ReactNode }) {
  const { project, role: mine } = useProject();
  if (mine !== role) {
    return (
      <Alert color="yellow" title={`You are not ${role === 'admin' ? 'an' : 'a'} ${role} on this project`}>
        <Button component={Link} to={rolePath(project.id, mine)} variant="light" size="xs" mt="xs">
          Go to the {roleLabel(mine).toLowerCase()} page
        </Button>
      </Alert>
    );
  }
  return <>{children}</>;
}
