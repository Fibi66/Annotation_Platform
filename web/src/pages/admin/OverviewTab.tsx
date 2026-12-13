import { Alert, Badge, Button, Card, Group, Loader, Progress, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useState } from 'react';
import { TASK_STATUSES, type CreateTasksResult, type ImportResult, type Overview } from '../../../../shared/api';
import { api, ApiError, useApi } from '../../api';
import { statusColor, statusLabel } from '../../labels';

export const percent = (value: number | null) => (value === null ? '—' : `${Math.round(value * 100)}%`);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function OverviewTab({ projectId }: { projectId: string }) {
  const base = `/api/projects/${projectId}/admin`;
  const { data, error, reload } = useApi<Overview>(`${base}/overview`);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState<'import' | 'tasks' | null>(null);

  const run = async (kind: 'import' | 'tasks') => {
    setBusy(kind);
    try {
      if (kind === 'import') {
        setImportResult(await api<ImportResult>(`${base}/import`, { method: 'POST' }));
      } else {
        const { created } = await api<CreateTasksResult>(`${base}/tasks`, { method: 'POST' });
        notifications.show({ color: 'green', message: created ? `Created ${plural(created, 'task')}.` : 'Every imported item already has a task.' });
      }
      reload();
    } catch (err) {
      notifications.show({ color: 'red', title: 'That did not work', message: err instanceof ApiError ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  };

  if (error) return <Alert color="red">{error.message}</Alert>;
  if (!data) return <Loader />;
  const { data: file } = data;

  return (
    <Stack gap="md">
      <SimpleGrid cols={{ base: 1, md: 2 }}>
        <Card withBorder padding="lg">
          <Stack gap="sm">
            <Title order={4}>Data</Title>
            {file.fileError && <Alert color="red">The data file cannot be read: {file.fileError}</Alert>}
            <Group justify="space-between" wrap="nowrap">
              <Text data-testid="not-imported">
                {file.notImported > 0
                  ? `${plural(file.notImported, 'item')} in the data file ${file.notImported === 1 ? 'is' : 'are'} not imported yet`
                  : `All ${plural(file.imported, 'item')} from the data file ${file.imported === 1 ? 'is' : 'are'} imported`}
              </Text>
              <Button onClick={() => void run('import')} loading={busy === 'import'} variant="light">
                Import
              </Button>
            </Group>
            <Text size="xs" c="dimmed">
              Reads {file.file}. Items already imported are skipped, never overwritten.
              {file.problems > 0 && ` ${plural(file.problems, 'item')} cannot be imported.`}
            </Text>
            {importResult && <ImportSummary result={importResult} />}
            <Group justify="space-between" wrap="nowrap">
              <Text data-testid="without-task">
                {file.withoutTask > 0
                  ? `${plural(file.withoutTask, 'imported item')} ${file.withoutTask === 1 ? 'has' : 'have'} no task yet`
                  : 'Every imported item has a task'}
              </Text>
              <Button onClick={() => void run('tasks')} loading={busy === 'tasks'} disabled={file.withoutTask === 0}>
                Create tasks
              </Button>
            </Group>
          </Stack>
        </Card>

        <Card withBorder padding="lg">
          <Stack gap="sm">
            <Group justify="space-between">
              <Title order={4}>Progress</Title>
              <Text fw={700} data-testid="progress">
                {data.total ? `${data.counts.passed} of ${plural(data.total, 'task')} passed` : 'No tasks yet'}
              </Text>
            </Group>
            <Progress.Root size="xl">
              {TASK_STATUSES.map((s) =>
                data.counts[s] ? (
                  <Progress.Section key={s} value={(data.counts[s] / data.total) * 100} color={statusColor(s)} />
                ) : null,
              )}
            </Progress.Root>
            <Group gap="xs">
              {TASK_STATUSES.map((s) => (
                <Badge key={s} color={statusColor(s)} variant="light" data-testid={`count-${s}`}>
                  {statusLabel(s)}: {data.counts[s]}
                </Badge>
              ))}
            </Group>
            <Group gap="xl" mt="xs">
              <div>
                <Text size="xs" c="dimmed">
                  Pass rate
                </Text>
                <Text size="xl" fw={700} data-testid="pass-rate">
                  {percent(data.passRate)}
                </Text>
              </div>
              <div>
                <Text size="xs" c="dimmed">
                  Review decisions
                </Text>
                <Text size="xl" fw={700}>
                  {data.reviews}
                </Text>
              </div>
            </Group>
          </Stack>
        </Card>
      </SimpleGrid>

      <Card withBorder padding="lg">
        <Title order={4} mb="sm">
          Workers
        </Title>
        <Table striped data-testid="worker-table">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Worker</Table.Th>
              <Table.Th>Tasks</Table.Th>
              <Table.Th>Waiting for review</Table.Th>
              <Table.Th>Returned</Table.Th>
              <Table.Th>Passed</Table.Th>
              <Table.Th>Reviews</Table.Th>
              <Table.Th>Pass rate</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {data.workers.map((w) => (
              <Table.Tr key={w.id}>
                <Table.Td>{w.name}</Table.Td>
                <Table.Td>{w.assigned}</Table.Td>
                <Table.Td>{w.waiting}</Table.Td>
                <Table.Td>{w.returned}</Table.Td>
                <Table.Td>{w.passed}</Table.Td>
                <Table.Td>{w.reviews}</Table.Td>
                <Table.Td>{percent(w.passRate)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>
    </Stack>
  );
}

function ImportSummary({ result }: { result: ImportResult }) {
  const nothingNew = result.imported === 0;
  return (
    <Alert color={result.problems.length ? 'yellow' : nothingNew ? 'gray' : 'green'} data-testid="import-result">
      <Stack gap={4}>
        <Text size="sm">
          {nothingNew
            ? `All ${plural(result.alreadyImported, 'item')} were already imported. Nothing was overwritten.`
            : `Imported ${plural(result.imported, 'item')}.${result.alreadyImported ? ` Skipped ${result.alreadyImported} already imported.` : ''}`}
        </Text>
        {result.problems.length > 0 && (
          <>
            <Text size="sm" fw={600}>
              {plural(result.problems.length, 'item')} could not be imported:
            </Text>
            {result.problems.map((p) => (
              <Text size="sm" key={p.index}>
                Item {p.index}
                {p.id ? ` (id "${p.id}")` : ''}: {p.reason}
              </Text>
            ))}
          </>
        )}
      </Stack>
    </Alert>
  );
}
