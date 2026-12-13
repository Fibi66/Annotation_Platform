import { Alert, Badge, Card, Container, Group, Loader, Progress, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { Link } from 'react-router';
import type { PortalResponse, PortalTodo } from '../../../shared/api';
import { useApi } from '../api';
import { modalityColor, modalityLabel, roleColor, roleLabel, rolePath } from '../labels';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What is waiting for me in one project: my tasks as a worker, the queue as a reviewer, progress as an admin. */
function Todo({ todo }: { todo: PortalTodo }) {
  if (todo.role === 'worker') {
    if (!todo.toDo && !todo.returned) return <Text size="sm" c="dimmed">Nothing to do right now</Text>;
    return (
      <Group gap="xs">
        <Text size="sm">
          <b>{todo.toDo}</b> to do
        </Text>
        {todo.returned > 0 && (
          <Badge color="red" variant="light">
            {todo.returned} returned
          </Badge>
        )}
      </Group>
    );
  }
  if (todo.role === 'reviewer') {
    if (!todo.waiting) return <Text size="sm" c="dimmed">Nothing waiting for review</Text>;
    return (
      <Text size="sm">
        <b>{todo.waiting}</b> waiting for review
      </Text>
    );
  }
  const notes = [
    todo.notImported ? plural(todo.notImported, 'item not imported', 'items not imported') : '',
    todo.unassigned ? plural(todo.unassigned, 'task not assigned', 'tasks not assigned') : '',
  ].filter(Boolean);
  return (
    <Stack gap={4}>
      <Text size="sm">{todo.total ? `${todo.passed} of ${plural(todo.total, 'task', 'tasks')} passed` : 'No tasks yet'}</Text>
      {todo.total > 0 && <Progress value={(todo.passed / todo.total) * 100} size="sm" color="green" />}
      {notes.length > 0 && (
        <Text size="xs" c="orange.8">
          {notes.join(' · ')}
        </Text>
      )}
    </Stack>
  );
}

/** The unified portal: every project I am in, my role there, and what is waiting for me. */
export function PortalPage() {
  const { data, error, loading } = useApi<PortalResponse>('/api/portal');

  return (
    <Container size="lg">
      <Stack gap="lg">
        <div>
          <Title order={2}>My projects</Title>
          <Text c="dimmed">Each card opens the page for your role in that project.</Text>
        </div>
        {loading && !data && <Loader />}
        {error && <Alert color="red">{error.message}</Alert>}
        {data && data.projects.length === 0 && <Alert color="gray">You are not a member of any project yet.</Alert>}
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
          {data?.projects.map((p) => (
            <Card
              key={p.id}
              component={Link}
              to={rolePath(p.id, p.role)}
              withBorder
              padding="lg"
              className="hover-card"
              data-testid={`project-${p.id}`}
            >
              <Stack gap="sm">
                <Group justify="space-between" align="flex-start" wrap="nowrap">
                  <Text fw={700} size="lg">
                    {p.name}
                  </Text>
                  <Badge color={modalityColor(p.modality)} variant="light">
                    {modalityLabel(p.modality)}
                  </Badge>
                </Group>
                {p.description && (
                  <Text size="sm" c="dimmed">
                    {p.description}
                  </Text>
                )}
                <Group gap="xs">
                  <Badge color={roleColor(p.role)}>{roleLabel(p.role)}</Badge>
                </Group>
                <div data-testid={`todo-${p.id}`}>
                  <Todo todo={p.todo} />
                </div>
              </Stack>
            </Card>
          ))}
        </SimpleGrid>
      </Stack>
    </Container>
  );
}
