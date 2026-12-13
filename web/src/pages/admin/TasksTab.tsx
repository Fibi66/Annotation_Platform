import { Alert, Badge, Button, Card, Checkbox, Group, Loader, Select, Stack, Table, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { TASK_STATUSES, type AssignResult, type TaskListResponse } from '../../../../shared/api';
import { api, ApiError, useApi } from '../../api';
import { formatTime, statusColor, statusLabel } from '../../labels';

export function TasksTab({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const [status, setStatus] = useState<string | null>(null);
  const [worker, setWorker] = useState<string | null>(null);
  const query = new URLSearchParams({ ...(status ? { status } : {}), ...(worker ? { worker } : {}) }).toString();
  const { data, error, reload } = useApi<TaskListResponse>(`/api/projects/${projectId}/admin/tasks${query ? `?${query}` : ''}`);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [assignTo, setAssignTo] = useState<string | null>(null);
  const [result, setResult] = useState<AssignResult | null>(null);
  const [busy, setBusy] = useState(false);

  const tasks = useMemo(() => data?.tasks ?? [], [data]);
  const workers = data?.workers ?? [];
  const nameOf = (id: string) => workers.find((w) => w.id === id)?.name ?? id;
  const allSelected = tasks.length > 0 && tasks.every((t) => selected.has(t.id));

  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const assign = async () => {
    if (!assignTo || selected.size === 0) return;
    setBusy(true);
    try {
      const res = await api<AssignResult>(`/api/projects/${projectId}/admin/assign`, {
        body: { taskIds: [...selected], workerId: assignTo },
      });
      setResult(res);
      if (res.assigned.length) {
        notifications.show({ color: 'green', message: `Assigned ${res.assigned.length} task${res.assigned.length === 1 ? '' : 's'} to ${nameOf(assignTo)}.` });
      }
      setSelected(new Set());
      reload();
    } catch (err) {
      notifications.show({ color: 'red', title: 'Could not assign', message: err instanceof ApiError ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  if (error) return <Alert color="red">{error.message}</Alert>;

  return (
    <Stack gap="md">
      <Card withBorder padding="md">
        <Group justify="space-between" align="flex-end">
          <Group align="flex-end">
            <Select
              label="Status"
              placeholder="All statuses"
              clearable
              value={status}
              onChange={setStatus}
              data={TASK_STATUSES.map((s) => ({ value: s, label: statusLabel(s) }))}
              w={190}
            />
            <Select
              label="Worker"
              placeholder="All workers"
              clearable
              value={worker}
              onChange={setWorker}
              data={workers.map((w) => ({ value: w.id, label: w.name }))}
              w={190}
            />
          </Group>
          <Group align="flex-end">
            <Select
              label={`Assign ${selected.size || ''} selected to`}
              placeholder="Pick a worker"
              value={assignTo}
              onChange={setAssignTo}
              data={workers.map((w) => ({ value: w.id, label: w.name }))}
              w={200}
              data-testid="assign-to"
            />
            <Button onClick={() => void assign()} disabled={!assignTo || selected.size === 0} loading={busy} data-testid="assign">
              Assign
            </Button>
          </Group>
        </Group>
      </Card>

      {result && result.skipped.length > 0 && (
        <Alert color="yellow" title="Some tasks were not assigned" withCloseButton onClose={() => setResult(null)} data-testid="assign-skipped">
          {result.skipped.map((s) => (
            <Text size="sm" key={s.taskId}>
              Task #{s.taskId}: {s.reason}
            </Text>
          ))}
        </Alert>
      )}

      <Card withBorder padding={0}>
        {!data ? (
          <Loader m="md" />
        ) : tasks.length === 0 ? (
          <Text c="dimmed" p="md">
            No tasks match. Import items and create tasks on the Overview tab.
          </Text>
        ) : (
          <Table highlightOnHover data-testid="task-table">
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={40}>
                  <Checkbox
                    aria-label="Select all"
                    checked={allSelected}
                    indeterminate={!allSelected && tasks.some((t) => selected.has(t.id))}
                    onChange={() => setSelected(allSelected ? new Set() : new Set(tasks.map((t) => t.id)))}
                  />
                </Table.Th>
                <Table.Th>Task</Table.Th>
                <Table.Th>Item</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th>Worker</Table.Th>
                <Table.Th>Round</Table.Th>
                <Table.Th>Updated</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {tasks.map((t) => (
                <Table.Tr
                  key={t.id}
                  style={{ cursor: 'pointer' }}
                  bg={t.mediaMissing ? 'red.0' : undefined}
                  onClick={() => navigate(`/p/${projectId}/admin/tasks/${t.id}`)}
                  data-testid={`task-row-${t.id}`}
                >
                  <Table.Td onClick={(e) => e.stopPropagation()}>
                    <Checkbox aria-label={`Select task ${t.id}`} checked={selected.has(t.id)} onChange={() => toggle(t.id)} />
                  </Table.Td>
                  <Table.Td>#{t.id}</Table.Td>
                  <Table.Td>{t.itemId}</Table.Td>
                  <Table.Td>
                    <Badge color={statusColor(t.status)} variant="light">
                      {statusLabel(t.status)}
                    </Badge>
                  </Table.Td>
                  <Table.Td>{t.workerName ?? <Text c="dimmed">—</Text>}</Table.Td>
                  <Table.Td>{t.round}</Table.Td>
                  <Table.Td>{formatTime(t.updatedAt)}</Table.Td>
                  <Table.Td>
                    {t.mediaMissing && (
                      <Badge color="red" variant="filled">
                        File not found
                      </Badge>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Card>
    </Stack>
  );
}
