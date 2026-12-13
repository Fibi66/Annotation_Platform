import { Alert, Button, Table } from '@mantine/core';
import { IconArrowBackUp, IconCircleDashed, IconInbox, IconPlayerPlay, IconSend } from '@tabler/icons-react';
import { Link, useNavigate } from 'react-router';
import type { TaskSummary, WorkListResponse } from '../../../../shared/api';
import { useApi } from '../../api';
import { CountBadge, EmptyState, Page, PageSkeleton, Section, StatusBadge } from '../../components/ui';
import { relativeTime } from '../../labels';
import { ProjectHeader, RoleGate, useProject } from '../../project';
import { defaultWorkView, useView, WORK_VIEWS, type WorkView } from '../../views';

const VIEW: Record<WorkView, { title: string; empty: string; action: string; icon: typeof IconInbox; time: string }> = {
  returned: { title: 'Returned', empty: 'Nothing returned', action: 'Fix', icon: IconArrowBackUp, time: 'Returned' },
  todo: { title: 'To do', empty: 'Nothing to do', action: 'Start', icon: IconCircleDashed, time: 'Assigned' },
  submitted: { title: 'Submitted', empty: 'Nothing submitted yet', action: 'View', icon: IconSend, time: 'Updated' },
};

/** My tasks in this project. The sidebar picks the list; the button opens the next task. */
export function WorkListPage() {
  return (
    <RoleGate role="worker">
      <WorkList />
    </RoleGate>
  );
}

function TaskTable({ tasks, view }: { tasks: TaskSummary[]; view: WorkView }) {
  const { project } = useProject();
  const navigate = useNavigate();
  const path = (id: number) => `/p/${project.id}/work/tasks/${id}`;
  const showRound = view !== 'todo';

  return (
    <Table className="data-table" data-testid={`col-${view}`}>
      <Table.Thead>
        <Table.Tr>
          <Table.Th w={90}>Task</Table.Th>
          <Table.Th>Item</Table.Th>
          {view === 'submitted' && <Table.Th>Status</Table.Th>}
          {showRound && <Table.Th>Round</Table.Th>}
          <Table.Th>{VIEW[view].time}</Table.Th>
          <Table.Th w={90} />
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {tasks.map((task) => (
          <Table.Tr key={task.id} data-clickable onClick={() => navigate(path(task.id))} data-testid={`work-task-${task.id}`}>
            <Table.Td fw={500} className="tnum">
              #{task.id}
            </Table.Td>
            <Table.Td>
              <span className="mono">{task.itemId}</span>
            </Table.Td>
            {view === 'submitted' && (
              <Table.Td>
                <StatusBadge status={task.status} />
              </Table.Td>
            )}
            {showRound && <Table.Td className="tnum">{task.round}</Table.Td>}
            <Table.Td c="dimmed">{relativeTime(task.updatedAt)}</Table.Td>
            <Table.Td ta="right">
              <Button
                component={Link}
                to={path(task.id)}
                size="compact-sm"
                variant={view === 'submitted' ? 'subtle' : 'default'}
                color={view === 'submitted' ? 'gray' : undefined}
                onClick={(e) => e.stopPropagation()}
              >
                {VIEW[view].action}
              </Button>
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

function WorkList() {
  const { project } = useProject();
  const { data, error } = useApi<WorkListResponse>(`/api/projects/${project.id}/work/tasks`);
  const view = useView(
    WORK_VIEWS,
    data ? defaultWorkView({ returned: data.returned.length, toDo: data.todo.length, submitted: data.submitted.length }) : null,
  );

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

  const next = data.returned[0] ?? data.todo[0];
  const tasks = data[view];
  const nothingYet = !data.todo.length && !data.returned.length && !data.submitted.length;

  return (
    <Page>
      <ProjectHeader
        actions={
          next && (
            <Button
              component={Link}
              to={`/p/${project.id}/work/tasks/${next.id}`}
              size="md"
              leftSection={next.status === 'returned' ? <IconArrowBackUp size={18} /> : <IconPlayerPlay size={18} />}
              data-testid="start-next"
            >
              {next.status === 'returned' ? 'Fix returned task' : 'Start labeling'}
            </Button>
          )
        }
      />

      <Section
        title={VIEW[view].title}
        actions={tasks.length > 0 && <CountBadge count={tasks.length} tone={view === 'returned' ? 'attention' : undefined} />}
        flush
        testId="work-list"
      >
        {tasks.length ? (
          <TaskTable tasks={tasks} view={view} />
        ) : (
          <EmptyState
            icon={nothingYet ? IconInbox : VIEW[view].icon}
            title={nothingYet ? 'No tasks assigned to you yet' : VIEW[view].empty}
            compact
            testId={nothingYet ? 'work-empty' : `empty-${view}`}
          />
        )}
      </Section>
    </Page>
  );
}
