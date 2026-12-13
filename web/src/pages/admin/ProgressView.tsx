import { Table, Text } from '@mantine/core';
import { Link } from 'react-router';
import { TASK_STATUSES, type Overview } from '../../../../shared/api';
import { Section } from '../../components/ui';
import { statusColor, statusLabel } from '../../labels';
import { useProject } from '../../project';
import { viewPath } from '../../views';

export const percent = (value: number | null) => (value === null ? '—' : `${Math.round(value * 100)}%`);

/** How far the project is: tasks by status, the pass rate, and each worker's share. */
export function ProgressView({ overview }: { overview: Overview }) {
  const { project } = useProject();
  const { counts, total } = overview;
  const tasksPath = viewPath(project.id, 'admin', 'tasks');

  return (
    <>
      <Section title="Tasks" testId="progress-card">
        <div className="progress-head">
          <div>
            <span className="stat-value tnum" data-testid="progress">
              {counts.passed}
              <Text span c="dimmed" fw={500} size="xl">
                {' '}
                / {total}
              </Text>
            </span>
            <Text size="sm" c="dimmed">
              passed
            </Text>
          </div>
          <div style={{ textAlign: 'right' }}>
            <span className="stat-value tnum" data-testid="pass-rate">
              {percent(overview.passRate)}
            </span>
            <Text size="sm" c="dimmed">
              pass rate
            </Text>
          </div>
        </div>
        <div className="progress-track progress-track-lg" aria-hidden>
          {TASK_STATUSES.map((s) =>
            counts[s] ? <div key={s} style={{ width: `${(counts[s] / total) * 100}%`, background: statusColor(s) }} /> : null,
          )}
        </div>
        <div className="legend">
          {TASK_STATUSES.map((s) => (
            <Link key={s} to={`${tasksPath}&status=${s}`} className="legend-item" data-testid={`count-${s}`} data-count={counts[s]}>
              <span className="status-dot" style={{ background: statusColor(s) }} />
              {statusLabel(s)}
              <span className="tnum legend-count">{counts[s]}</span>
            </Link>
          ))}
        </div>
      </Section>

      <Section title="Workers" flush testId="workers-card">
        <Table className="data-table" data-testid="worker-table">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Worker</Table.Th>
              <Table.Th ta="right">Tasks</Table.Th>
              <Table.Th ta="right">In review</Table.Th>
              <Table.Th ta="right">Returned</Table.Th>
              <Table.Th ta="right">Passed</Table.Th>
              <Table.Th ta="right">Pass rate</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {overview.workers.map((w) => (
              <Table.Tr key={w.id}>
                <Table.Td fw={500}>{w.name}</Table.Td>
                <Table.Td ta="right" className="tnum">
                  {w.assigned}
                </Table.Td>
                <Table.Td ta="right" className="tnum">
                  {w.waiting}
                </Table.Td>
                <Table.Td ta="right" className="tnum">
                  {w.returned}
                </Table.Td>
                <Table.Td ta="right" className="tnum">
                  {w.passed}
                </Table.Td>
                <Table.Td ta="right" className="tnum">
                  {percent(w.passRate)}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Section>
    </>
  );
}
