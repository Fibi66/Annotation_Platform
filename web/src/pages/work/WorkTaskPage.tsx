import { Button } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconFileAlert, IconRefresh } from '@tabler/icons-react';
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { buildAnnotationSchema, checkAnnotation, type Annotation } from '../../../../shared/annotation/schema';
import type { Issue, SubmitResponse, TaskDetail } from '../../../../shared/api';
import { api, ApiError } from '../../api';
import { Shortcuts } from '../../components/Shortcuts';
import { TaskLoader } from '../../components/TaskLoader';
import { Guidelines, Notice, ReviewNote, roundFact, TaskHeader } from '../../components/TaskBits';
import { useLeaveGuard } from '../../leave-guard';
import { RoleGate, useProject } from '../../project';
import { MOD_KEY, sameJson } from '../../util';
import { Workspace } from '../../workspace/Workspace';

/** One of my tasks: annotate and submit, or fix and resubmit when it came back. */
export function WorkTaskPage() {
  const { project } = useProject();
  return (
    <RoleGate role="worker">
      <TaskLoader backTo={`/p/${project.id}/work`} backLabel="My tasks">
        {(detail, reload, key) => <TaskEditor key={key} detail={detail} onReload={reload} />}
      </TaskLoader>
    </RoleGate>
  );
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
  const guard = useLeaveGuard(editable && !sameJson(value, initial));
  const missing = Object.values(detail.media).some((m) => m.missing);
  const blocked = missing || conflict !== null;

  const change = (next: Annotation, control: string) => {
    setValue(next);
    setIssues((prev) => prev.filter((issue) => issue.path[0] !== control));
  };

  const submit = async () => {
    if (busy || blocked) return;
    const checked = checkAnnotation(schema, value);
    if (!checked.ok) {
      setIssues(checked.issues);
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
        message: res.next ? `Task #${task.id} submitted.` : `Task #${task.id} submitted. No more tasks for now.`,
      });
      navigate(res.next ? `/p/${project.id}/work/tasks/${res.next}` : `/p/${project.id}/work`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) setIssues(err.issues ?? []);
      else if (err instanceof ApiError && err.status === 409) setConflict(err);
      else notifications.show({ color: 'red', title: 'Not submitted', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  // ⌘/Ctrl+Enter submits from anywhere on the page.
  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    void submit();
  });
  useEffect(() => {
    if (!editable) return;
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, [editable]);

  const notice = (
    <>
      {task.status === 'returned' && last && <ReviewNote round={last} testId="rework-banner" />}
      {task.status === 'passed' && last && <ReviewNote round={last} />}
      {missing && (
        <Notice tone="error" icon={<IconFileAlert size={16} stroke={2} />} title="A file of this item is missing">
          <p className="notice-text">Ask the admin to restore it.</p>
        </Notice>
      )}
      {conflict && (
        <Notice tone="warning" icon={<IconRefresh size={16} stroke={2} />} title="Not submitted" testId="submit-conflict">
          <p className="notice-text">{conflict.message}</p>
          <Button size="xs" variant="default" onClick={onReload}>
            Reload the task
          </Button>
        </Notice>
      )}
    </>
  );

  const footer = editable ? (
    <Button
      fullWidth
      size="md"
      onClick={() => void submit()}
      loading={busy}
      disabled={blocked}
      rightSection={<span className="kbd-hint">{MOD_KEY} ↵</span>}
      data-testid="submit-task"
    >
      {task.status === 'returned' ? 'Submit again' : 'Submit'}
    </Button>
  ) : null;

  return (
    <div className="task-page">
      <TaskHeader
        id={task.id}
        status={task.status}
        facts={[<span className="mono">{detail.item.id}</span>, roundFact(editable ? task.round + 1 : task.round)]}
        actions={
          <>
            {editable && <Shortcuts definition={definition} />}
            <Guidelines text={definition.instructions} />
          </>
        }
      />
      <Workspace
        definition={definition}
        item={detail.item}
        media={detail.media}
        value={value}
        onChange={editable ? change : undefined}
        issues={issues}
        notice={notice}
        footer={footer}
      />
    </div>
  );
}
