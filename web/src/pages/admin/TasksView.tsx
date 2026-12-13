import { Alert, Button, Checkbox, CloseButton, Group, SegmentedControl, Select, Table, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconAlertTriangle, IconInbox } from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { TASK_STATUSES, type AssignResult, type TaskListResponse, type TaskStatus } from '../../../../shared/api';
import { api, ApiError, useApi } from '../../api';
import { useMyProjects } from '../../components/Shell';
import { EmptyState, Section, SkeletonRows, StatusBadge } from '../../components/ui';
import { relativeTime, statusLabel } from '../../labels';
import { useProject } from '../../project';
import { plural } from '../../util';

/** Every task, filtered by status and worker; pick rows to hand them to a worker. */
export function TasksView() {
  const { project } = useProject();
  const portal = useMyProjects();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const status = TASK_STATUSES.includes(params.get('status') as TaskStatus) ? (params.get('status') as TaskStatus) : null;
  const [worker, setWorker] = useState<string | null>(null);
  const query = new URLSearchParams({ ...(status ? { status } : {}), ...(worker ? { worker } : {}) }).toString();
  const { data, error, reload } = useApi<TaskListResponse>(`/api/projects/${project.id}/admin/tasks${query ? `?${query}` : ''}`);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [assignTo, setAssignTo] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<AssignResult['skipped']>([]);
  const [busy, setBusy] = useState(false);

  // A new filter starts a new selection, so nothing hidden stays picked.
  useEffect(() => setSelected(new Set()), [query]);

  const tasks = useMemo(() => data?.tasks ?? [], [data]);
  const workers = data?.workers ?? [];
  const allSelected = tasks.length > 0 && tasks.every((t) => selected.has(t.id));

  const setStatus = (value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === 'all') next.delete('status');
        else next.set('status', value);
        return next;
      },
      { replace: true },
    );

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
      const res = await api<AssignResult>(`/api/projects/${project.id}/admin/assign`, {
        body: { taskIds: [...selected], workerId: assignTo },
      });
      setSkipped(res.skipped);
      if (res.assigned.length) {
        const name = workers.find((w) => w.id === assignTo)?.name ?? assignTo;
        notifications.show({ color: 'green', message: `${plural(res.assigned.length, 'task')} assigned to ${name}` });
      }
      setSelected(new Set());
      reload();
      portal.reload();
    } catch (err) {
      notifications.show({ color: 'red', title: 'Could not assign', message: err instanceof ApiError ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Section
        title="Tasks"
        flush
        testId="tasks-card"
        actions={
          <Group gap="xs" wrap="nowrap">
            <SegmentedControl
              size="xs"
              value={status ?? 'all'}
              onChange={setStatus}
              data={[{ value: 'all', label: 'All' }, ...TASK_STATUSES.map((s) => ({ value: s, label: statusLabel(s) }))]}
              data-testid="status-filter"
            />
            <Select
              size="xs"
              placeholder="All workers"
              clearable
              value={worker}
              onChange={setWorker}
              data={workers.map((w) => ({ value: w.id, label: w.name }))}
              w={150}
              aria-label="Worker"
              data-testid="worker-filter"
            />
          </Group>
        }
      >
        {error ? (
          <Alert color="red" variant="light" m="md">
            {error.message}
          </Alert>
        ) : !data ? (
          <SkeletonRows />
        ) : tasks.length === 0 ? (
          <EmptyState icon={IconInbox} title="No tasks" compact testId="tasks-empty" />
        ) : (
          <Table className="data-table" data-testid="task-table">
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={44}>
                  <Checkbox
                    aria-label="Select all"
                    checked={allSelected}
                    indeterminate={!allSelected && tasks.some((t) => selected.has(t.id))}
                    onChange={() => setSelected(allSelected ? new Set() : new Set(tasks.map((t) => t.id)))}
                    data-testid="select-all"
                  />
                </Table.Th>
                <Table.Th w={80}>Task</Table.Th>
                <Table.Th>Item</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th>Worker</Table.Th>
                <Table.Th>Round</Table.Th>
                <Table.Th>Updated</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {tasks.map((t) => (
                <Table.Tr
                  key={t.id}
                  data-clickable
                  data-selected={selected.has(t.id) || undefined}
                  onClick={() => navigate(`/p/${project.id}/admin/tasks/${t.id}`)}
                  data-testid={`task-row-${t.id}`}
                >
                  <Table.Td onClick={(e) => e.stopPropagation()}>
                    <Checkbox aria-label={`Select task ${t.id}`} checked={selected.has(t.id)} onChange={() => toggle(t.id)} />
                  </Table.Td>
                  <Table.Td fw={500} className="tnum">
                    #{t.id}
                  </Table.Td>
                  <Table.Td>
                    <Group gap={6} wrap="nowrap">
                      <span className="mono">{t.itemId}</span>
                      {t.mediaMissing && (
                        <IconAlertTriangle size={15} color="var(--mantine-color-red-7)" aria-label="File not found" data-testid="media-missing" />
                      )}
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <StatusBadge status={t.status} testId={`status-${t.id}`} />
                  </Table.Td>
                  <Table.Td>{t.workerName ?? <Text c="dimmed">—</Text>}</Table.Td>
                  <Table.Td className="tnum">{t.round || <Text c="dimmed">—</Text>}</Table.Td>
                  <Table.Td c="dimmed">{relativeTime(t.updatedAt)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Section>

      {skipped.length > 0 && (
        <Alert color="yellow" variant="light" withCloseButton onClose={() => setSkipped([])} data-testid="assign-skipped">
          {skipped.map((s) => (
            <Text size="sm" key={s.taskId}>
              Task #{s.taskId}: {s.reason}
            </Text>
          ))}
        </Alert>
      )}

      {selected.size > 0 && (
        <div className="action-bar" role="region" aria-label="Selected tasks">
          <Text size="sm" fw={600} className="tnum">
            {selected.size} selected
          </Text>
          <Select
            size="sm"
            placeholder="Assign to…"
            value={assignTo}
            onChange={setAssignTo}
            data={workers.map((w) => ({ value: w.id, label: w.name }))}
            w={180}
            comboboxProps={{ position: 'top' }}
            data-testid="assign-to"
          />
          <Button size="sm" onClick={() => void assign()} disabled={!assignTo} loading={busy} data-testid="assign">
            Assign
          </Button>
          <CloseButton aria-label="Clear selection" onClick={() => setSelected(new Set())} />
        </div>
      )}
    </>
  );
}
