import { Alert, Badge, Button, Card, Group, List, Loader, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import { Link, useNavigate } from 'react-router';
import type { ReviewListResponse } from '../../../../shared/api';
import { useApi } from '../../api';
import { Instructions, StatusBadge } from '../../components/TaskBits';
import { formatTime } from '../../labels';
import { RoleGate, useProject } from '../../project';
import { plural } from '../../util';

/** Tasks waiting for review, oldest first, and what I reviewed lately. */
export function ReviewListPage() {
  return (
    <RoleGate role="reviewer">
      <ReviewList />
    </RoleGate>
  );
}

function ReviewList() {
  const { project } = useProject();
  const navigate = useNavigate();
  const { data, error, loading } = useApi<ReviewListResponse>(`/api/projects/${project.id}/review/tasks`);
  if (error) return <Alert color="red">{error.message}</Alert>;
  if (loading && !data) return <Loader />;
  if (!data) return null;
  const next = data.waiting[0];
  const open = (id: number) => navigate(`/p/${project.id}/review/tasks/${id}`);

  return (
    <Stack gap="lg">
      <Group justify="space-between">
        <Text c="dimmed" data-testid="review-summary">
          {plural(data.waiting.length, 'task')} waiting for review · {data.reviewed.length} reviewed by you
        </Text>
        <Button component={Link} to={next ? `/p/${project.id}/review/tasks/${next.id}` : '#'} disabled={!next} data-testid="review-next">
          {next ? 'Review the oldest task' : 'Nothing to review'}
        </Button>
      </Group>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
        <Card withBorder padding="md">
          <Text size="xs" tt="uppercase" fw={700} c="dimmed" mb={4}>
            What you check
          </Text>
          <List size="sm" type="ordered">
            {project.definition.review.checklist.map((item) => (
              <List.Item key={item}>{item}</List.Item>
            ))}
          </List>
          <Text size="xs" c="dimmed" mt="xs">
            Pass needs every item. Returning needs a comment for the worker.
          </Text>
        </Card>
        <Instructions text={project.definition.instructions} />
      </SimpleGrid>

      <Stack gap="xs">
        <Group gap="xs">
          <Title order={4}>Waiting for review</Title>
          <Badge variant="light" color="gray">
            {data.waiting.length}
          </Badge>
        </Group>
        {data.waiting.length === 0 ? (
          <Text size="sm" c="dimmed">
            Nothing is waiting. Submitted tasks show up here.
          </Text>
        ) : (
          <Card withBorder padding={0}>
            <Table highlightOnHover data-testid="review-queue">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Task</Table.Th>
                  <Table.Th>Item</Table.Th>
                  <Table.Th>Worker</Table.Th>
                  <Table.Th>Round</Table.Th>
                  <Table.Th>Submitted</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {data.waiting.map((task) => (
                  <Table.Tr key={task.id} onClick={() => open(task.id)} style={{ cursor: 'pointer' }} data-testid={`queue-row-${task.id}`}>
                    <Table.Td>#{task.id}</Table.Td>
                    <Table.Td>{task.itemId}</Table.Td>
                    <Table.Td>{task.workerName}</Table.Td>
                    <Table.Td>{task.round > 1 ? <Badge color="orange" variant="light">round {task.round}</Badge> : task.round}</Table.Td>
                    <Table.Td>{formatTime(task.updatedAt)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Card>
        )}
      </Stack>

      {data.reviewed.length > 0 && (
        <Stack gap="xs">
          <Title order={4}>Reviewed by you</Title>
          <Card withBorder padding={0}>
            <Table highlightOnHover data-testid="reviewed-by-me">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Task</Table.Th>
                  <Table.Th>Item</Table.Th>
                  <Table.Th>Worker</Table.Th>
                  <Table.Th>Round</Table.Th>
                  <Table.Th>Your decision</Table.Th>
                  <Table.Th>Now</Table.Th>
                  <Table.Th>When</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {data.reviewed.map((row) => (
                  <Table.Tr key={`${row.taskId}:${row.round}`} onClick={() => open(row.taskId)} style={{ cursor: 'pointer' }}>
                    <Table.Td>#{row.taskId}</Table.Td>
                    <Table.Td>{row.itemId}</Table.Td>
                    <Table.Td>{row.workerName}</Table.Td>
                    <Table.Td>{row.round}</Table.Td>
                    <Table.Td>
                      <Badge color={row.decision === 'pass' ? 'green' : 'red'} variant="light">
                        {row.decision === 'pass' ? 'Passed' : 'Returned'}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      <StatusBadge status={row.status} />
                    </Table.Td>
                    <Table.Td>{formatTime(row.reviewedAt)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Card>
        </Stack>
      )}
    </Stack>
  );
}
