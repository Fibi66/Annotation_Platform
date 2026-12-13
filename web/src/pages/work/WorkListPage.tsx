import { Alert, Badge, Button, Card, Group, Loader, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { Link } from 'react-router';
import type { TaskSummary, WorkListResponse } from '../../../../shared/api';
import { useApi } from '../../api';
import { Instructions, StatusBadge } from '../../components/TaskBits';
import { formatTime } from '../../labels';
import { RoleGate, useProject } from '../../project';
import { plural } from '../../util';

function TaskColumn({ title, tasks, empty, projectId, testId }: { title: string; tasks: TaskSummary[]; empty: string; projectId: string; testId: string }) {
  return (
    <Stack gap="xs" data-testid={testId}>
      <Group gap="xs">
        <Title order={4}>{title}</Title>
        <Badge variant="light" color="gray">
          {tasks.length}
        </Badge>
      </Group>
      {tasks.length === 0 && (
        <Text size="sm" c="dimmed">
          {empty}
        </Text>
      )}
      {tasks.map((task) => (
        <Card
          key={task.id}
          component={Link}
          to={`/p/${projectId}/work/tasks/${task.id}`}
          withBorder
          padding="sm"
          className="hover-card"
          data-testid={`work-task-${task.id}`}
        >
          <Group justify="space-between" wrap="nowrap">
            <div>
              <Text fw={600}>Task #{task.id}</Text>
              <Text size="xs" c="dimmed">
                item {task.itemId}
                {task.round > 0 ? ` · ${plural(task.round, 'round')} submitted` : ''} · {formatTime(task.updatedAt)}
              </Text>
            </div>
            <StatusBadge status={task.status} />
          </Group>
        </Card>
      ))}
    </Stack>
  );
}

/** My tasks in this project: returned ones first, then to do, then what I have submitted. */
export function WorkListPage() {
  const { project } = useProject();
  return (
    <RoleGate role="worker">
      <WorkList projectId={project.id} instructions={project.definition.instructions} />
    </RoleGate>
  );
}

function WorkList({ projectId, instructions }: { projectId: string; instructions?: string }) {
  const { data, error, loading } = useApi<WorkListResponse>(`/api/projects/${projectId}/work/tasks`);
  if (error) return <Alert color="red">{error.message}</Alert>;
  if (loading && !data) return <Loader />;
  if (!data) return null;
  const next = data.returned[0] ?? data.todo[0];

  return (
    <Stack gap="lg">
      <Group justify="space-between">
        <Text c="dimmed" data-testid="work-summary">
          {data.returned.length > 0 ? `${plural(data.returned.length, 'task')} returned to you · ` : ''}
          {plural(data.todo.length, 'task')} to do · {data.submitted.length} submitted
        </Text>
        <Button component={Link} to={next ? `/p/${projectId}/work/tasks/${next.id}` : '#'} disabled={!next} data-testid="start-next">
          {next ? (next.status === 'returned' ? 'Fix the next returned task' : 'Start the next task') : 'Nothing to do'}
        </Button>
      </Group>
      <Instructions text={instructions} />
      <SimpleGrid cols={{ base: 1, md: 3 }} spacing="lg">
        <TaskColumn title="Returned to you" tasks={data.returned} empty="Nothing returned." projectId={projectId} testId="col-returned" />
        <TaskColumn title="To do" tasks={data.todo} empty="Nothing to do. The admin assigns tasks." projectId={projectId} testId="col-todo" />
        <TaskColumn title="Submitted" tasks={data.submitted} empty="Nothing submitted yet." projectId={projectId} testId="col-submitted" />
      </SimpleGrid>
    </Stack>
  );
}
