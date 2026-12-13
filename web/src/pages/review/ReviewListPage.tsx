import { Alert, Button, Table } from '@mantine/core';
import { IconChecks, IconInbox, IconPlayerPlay } from '@tabler/icons-react';
import { Link, useNavigate } from 'react-router';
import type { ReviewListResponse } from '../../../../shared/api';
import { useApi } from '../../api';
import { CountBadge, EmptyState, Page, PageSkeleton, Section, StatusBadge } from '../../components/ui';
import { relativeTime, statusColor } from '../../labels';
import { ProjectHeader, RoleGate, useProject } from '../../project';
import { REVIEW_VIEWS, useView } from '../../views';

/** Tasks waiting for review, oldest first, and what I reviewed lately. The sidebar picks the list. */
export function ReviewListPage() {
  return (
    <RoleGate role="reviewer">
      <ReviewList />
    </RoleGate>
  );
}

function Decision({ decision }: { decision: 'pass' | 'fail' }) {
  return (
    <span className="status">
      <span className="status-dot" style={{ background: statusColor(decision === 'pass' ? 'passed' : 'returned') }} />
      {decision === 'pass' ? 'Passed' : 'Returned'}
    </span>
  );
}

function ReviewList() {
  const { project } = useProject();
  const navigate = useNavigate();
  const { data, error } = useApi<ReviewListResponse>(`/api/projects/${project.id}/review/tasks`);
  const view = useView(REVIEW_VIEWS, data ? 'waiting' : null);

  if (error) {
    return (
      <Page>
        <Alert color="red" variant="light">
          {error.message}
        </Alert>
      </Page>
    );
  }
  if (!data || !view) return <PageSkeleton />;

  const next = data.waiting[0];
  const path = (id: number) => `/p/${project.id}/review/tasks/${id}`;
  const count = view === 'waiting' ? data.waiting.length : data.reviewed.length;

  return (
    <Page>
      <ProjectHeader
        actions={
          next && (
            <Button component={Link} to={path(next.id)} size="md" leftSection={<IconPlayerPlay size={18} />} data-testid="review-next">
              Start reviewing
            </Button>
          )
        }
      />

      <Section
        title={view === 'waiting' ? 'To review' : 'Reviewed'}
        actions={count > 0 && <CountBadge count={count} />}
        flush
        testId="review-list"
      >
        {view === 'waiting' &&
          (data.waiting.length ? (
            <Table className="data-table" data-testid="review-queue">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th w={90}>Task</Table.Th>
                  <Table.Th>Item</Table.Th>
                  <Table.Th>Worker</Table.Th>
                  <Table.Th>Round</Table.Th>
                  <Table.Th>Submitted</Table.Th>
                  <Table.Th w={90} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {data.waiting.map((task) => (
                  <Table.Tr key={task.id} data-clickable onClick={() => navigate(path(task.id))} data-testid={`queue-row-${task.id}`}>
                    <Table.Td fw={500} className="tnum">
                      #{task.id}
                    </Table.Td>
                    <Table.Td>
                      <span className="mono">{task.itemId}</span>
                    </Table.Td>
                    <Table.Td>{task.workerName}</Table.Td>
                    <Table.Td className="tnum">{task.round}</Table.Td>
                    <Table.Td c="dimmed">{relativeTime(task.updatedAt)}</Table.Td>
                    <Table.Td ta="right">
                      <Button component={Link} to={path(task.id)} size="compact-sm" variant="default" onClick={(e) => e.stopPropagation()}>
                        Review
                      </Button>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          ) : (
            <EmptyState icon={IconInbox} title="Nothing to review" compact testId="queue-empty" />
          ))}

        {view === 'reviewed' &&
          (data.reviewed.length ? (
            <Table className="data-table" data-testid="reviewed-by-me">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th w={90}>Task</Table.Th>
                  <Table.Th>Item</Table.Th>
                  <Table.Th>Worker</Table.Th>
                  <Table.Th>Round</Table.Th>
                  <Table.Th>Your decision</Table.Th>
                  <Table.Th>Now</Table.Th>
                  <Table.Th>Reviewed</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {data.reviewed.map((row) => (
                  <Table.Tr key={`${row.taskId}:${row.round}`} data-clickable onClick={() => navigate(path(row.taskId))}>
                    <Table.Td fw={500} className="tnum">
                      #{row.taskId}
                    </Table.Td>
                    <Table.Td>
                      <span className="mono">{row.itemId}</span>
                    </Table.Td>
                    <Table.Td>{row.workerName}</Table.Td>
                    <Table.Td className="tnum">{row.round}</Table.Td>
                    <Table.Td>
                      <Decision decision={row.decision} />
                    </Table.Td>
                    <Table.Td>
                      <StatusBadge status={row.status} testId={`now-${row.taskId}`} />
                    </Table.Td>
                    <Table.Td c="dimmed">{relativeTime(row.reviewedAt)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          ) : (
            <EmptyState icon={IconChecks} title="No reviews yet" compact testId="reviewed-empty" />
          ))}
      </Section>
    </Page>
  );
}
