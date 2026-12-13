import { Alert, Anchor, Button, Center, Group, Loader, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { buildAnnotationSchema, checkAnnotation, type Annotation } from '../../../../shared/annotation/schema';
import type { Issue, SubmitResponse, TaskDetail } from '../../../../shared/api';
import { api, ApiError, useApi } from '../../api';
import { Instructions, ReviewNote, TaskHeading } from '../../components/TaskBits';
import { useLeaveGuard } from '../../leave-guard';
import { RoleGate, useProject } from '../../project';
import { plural, sameJson } from '../../util';
import { Workspace } from '../../workspace/Workspace';

/** One of my tasks: annotate and submit, or fix and resubmit when it came back. */
export function WorkTaskPage() {
  const { project } = useProject();
  const { tid } = useParams();
  const { data, error, loading, reload } = useApi<TaskDetail>(`/api/projects/${project.id}/tasks/${tid}`);
  const [reloads, setReloads] = useState(0);

  let body;
  if (error) {
    body = (
      <Alert color="red" title="Cannot open this task">
        <Stack gap="xs" align="flex-start">
          <Text size="sm">{error.message}</Text>
          <Button component={Link} to={`/p/${project.id}/work`} variant="light" size="xs">
            Back to my tasks
          </Button>
        </Stack>
      </Alert>
    );
  } else if (!data || (loading && String(data.task.id) !== tid)) {
    body = (
      <Center py="xl">
        <Loader />
      </Center>
    );
  } else {
    body = (
      <TaskEditor
        key={`${data.task.id}:${data.task.round}:${data.task.status}:${reloads}`}
        detail={data}
        onReload={() => {
          setReloads((n) => n + 1);
          reload();
        }}
      />
    );
  }
  return <RoleGate role="worker">{body}</RoleGate>;
}

function TaskEditor({ detail, onReload }: { detail: TaskDetail; onReload: () => void }) {
  const { project } = useProject();
  const definition = project.definition;
  const navigate = useNavigate();
  const schema = useMemo(() => buildAnnotationSchema(definition), [definition]);
  const { task, rounds } = detail;
  const last = rounds.at(-1);
  const editable = task.status === 'assigned' || task.status === 'returned';
  // A returned task starts from the answer that came back; a new one starts empty.
  const initial = useMemo<Annotation>(() => (task.status === 'assigned' ? {} : (last?.result ?? {})), [task.status, last]);
  const [value, setValue] = useState<Annotation>(initial);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [conflict, setConflict] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = editable && !sameJson(value, initial);
  const guard = useLeaveGuard(dirty);
  const missing = Object.values(detail.media).some((m) => m.missing);

  const change = (next: Annotation, control: string) => {
    setValue(next);
    setIssues((prev) => prev.filter((issue) => issue.path[0] !== control));
  };

  const submit = async () => {
    const checked = checkAnnotation(schema, value);
    if (!checked.ok) {
      setIssues(checked.issues);
      notifications.show({ color: 'red', title: 'Not submitted yet', message: `Fix the ${plural(checked.issues.length, 'problem')} marked in red.` });
      return;
    }
    setBusy(true);
    try {
      const res = await api<SubmitResponse>(`/api/projects/${project.id}/work/tasks/${task.id}/submit`, {
        body: { seenRound: task.round, result: value },
      });
      guard.release();
      notifications.show({
        color: 'green',
        message: res.next ? `Task #${task.id} submitted. Here is your next task.` : `Task #${task.id} submitted. That was your last task for now.`,
      });
      navigate(res.next ? `/p/${project.id}/work/tasks/${res.next}` : `/p/${project.id}/work`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        setIssues(err.issues ?? []);
        notifications.show({ color: 'red', title: 'Not submitted', message: err.message });
      } else if (err instanceof ApiError && err.status === 409) {
        setConflict(err);
      } else {
        notifications.show({ color: 'red', title: 'Not submitted', message: err instanceof Error ? err.message : String(err) });
      }
    } finally {
      setBusy(false);
    }
  };

  const actions = editable ? (
    <Group justify="space-between" mt="xs">
      <Text size="xs" c="dimmed">
        {dirty ? 'Not submitted yet.' : task.status === 'returned' ? 'Your previous answer is filled in.' : ''}
      </Text>
      <Button onClick={() => void submit()} loading={busy} disabled={missing || conflict !== null} data-testid="submit-task">
        {task.status === 'returned' ? 'Submit again' : 'Submit'}
      </Button>
    </Group>
  ) : null;

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <TaskHeading id={task.id} itemId={detail.item.id} status={task.status} round={task.round} />
        <Anchor component={Link} to={`/p/${project.id}/work`} size="sm">
          Back to my tasks
        </Anchor>
      </Group>
      <Instructions text={definition.instructions} />
      {task.status === 'returned' && last && (
        <div data-testid="rework-banner">
          <ReviewNote round={last} />
        </div>
      )}
      {task.status === 'submitted' && (
        <Alert color="yellow" title="Waiting for review">
          You submitted round {task.round}. You can change it only if the reviewer returns it.
        </Alert>
      )}
      {task.status === 'passed' && last && <ReviewNote round={last} />}
      {missing && (
        <Alert color="red" title="This task cannot be submitted">
          A file of this item is missing from the project folder. Ask the admin to restore it.
        </Alert>
      )}
      {conflict && (
        <Alert color="orange" title="Not submitted" data-testid="submit-conflict">
          <Stack gap="xs" align="flex-start">
            <Text size="sm">{conflict.message}</Text>
            <Text size="xs" c="dimmed">
              Reloading shows the task as it is now and discards the changes on this page.
            </Text>
            <Button size="xs" variant="light" color="orange" onClick={onReload}>
              Reload the task
            </Button>
          </Stack>
        </Alert>
      )}
      <Workspace
        definition={definition}
        item={detail.item}
        media={detail.media}
        value={value}
        onChange={editable ? change : undefined}
        issues={issues}
        actions={actions}
      />
    </Stack>
  );
}
