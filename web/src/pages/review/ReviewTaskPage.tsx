import { Alert, Anchor, Button, Checkbox, Divider, Group, Stack, Text, Textarea } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Annotation, Region } from '../../../../shared/annotation/schema';
import type { Decision, Issue, ReviewResponse, TaskDetail } from '../../../../shared/api';
import { isRegionControl, type RegionControlDef } from '../../../../shared/controls';
import type { ProjectDefinition } from '../../../../shared/definition/schema';
import { api, ApiError } from '../../api';
import { RoundHistory } from '../../components/History';
import { TaskLoader } from '../../components/TaskLoader';
import { Instructions, ReviewNote, TaskHeading } from '../../components/TaskBits';
import { useLeaveGuard } from '../../leave-guard';
import { RoleGate, useProject } from '../../project';
import { regionNouns } from '../../regions';
import { sameJson } from '../../util';
import { errorAt } from '../../workspace/issues';
import { Workspace } from '../../workspace/Workspace';

/** "2", "2 and 3", "2, 3 and 5" */
const listing = (numbers: number[]) =>
  numbers.length === 1 ? String(numbers[0]) : `${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`;

/** Which regions changed, were added or were removed, matched by id: "segment 2 changed, 1 segment removed". */
function regionChanges(control: RegionControlDef, before: unknown, after: unknown): string {
  const list = (value: unknown) => (Array.isArray(value) ? (value as Region[]) : []);
  const old = new Map(list(before).map((r) => [r.id, r]));
  const now = list(after);
  const { noun, plural } = regionNouns(control);
  const changed: number[] = [];
  const added: number[] = [];
  now.forEach((region, i) => {
    const previous = old.get(region.id);
    if (!previous) added.push(i + 1);
    else if (!sameJson(previous, region)) changed.push(i + 1);
  });
  const removed = [...old.keys()].filter((id) => !now.some((r) => r.id === id)).length;
  const parts = [
    changed.length ? `${changed.length === 1 ? noun : plural} ${listing(changed)} changed` : '',
    added.length ? `${added.length === 1 ? noun : plural} ${listing(added)} added` : '',
    removed ? `${removed} ${removed === 1 ? noun : plural} removed` : '',
  ].filter(Boolean);
  return parts.length ? ` (${parts.join(', ')})` : '';
}

/** Controls whose answer differs between two rounds, by title; for region controls, which regions. */
function changedControls(definition: ProjectDefinition, before: Annotation, after: Annotation): string[] {
  return definition.controls
    .filter((c) => c.name in before || c.name in after)
    .filter((c) => !sameJson(before[c.name], after[c.name]))
    .map((c) => {
      const title = `“${(c.title ?? c.name).replace(/[.:]+$/, '')}”`;
      return isRegionControl(c) ? title + regionChanges(c, before[c.name], after[c.name]) : title;
    });
}

/** Review one submitted round: tick the checklist, then pass it or return it with a comment. */
export function ReviewTaskPage() {
  const { project } = useProject();
  const back = `/p/${project.id}/review`;
  return (
    <RoleGate role="reviewer">
      <TaskLoader backTo={back} backLabel="Back to the review queue">
        {(detail, reload, key) => <ReviewEditor key={key} detail={detail} onReload={reload} />}
      </TaskLoader>
    </RoleGate>
  );
}

function ReviewEditor({ detail, onReload }: { detail: TaskDetail; onReload: () => void }) {
  const { project } = useProject();
  const definition = project.definition;
  const navigate = useNavigate();
  const { task, rounds } = detail;
  const last = rounds.at(-1)!;
  const previous = rounds.at(-2);
  const [shown, setShown] = useState(last.round);
  const canReview = task.status === 'submitted' && shown === last.round;
  const checklist = definition.review.checklist;
  const [checked, setChecked] = useState<number[]>([]);
  const [comment, setComment] = useState('');
  const [issues, setIssues] = useState<Issue[]>([]);
  const [conflict, setConflict] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState<Decision | null>(null);
  const guard = useLeaveGuard(task.status === 'submitted' && (checked.length > 0 || comment.trim() !== ''));
  const changed = previous ? changedControls(definition, previous.result, last.result) : null;

  const send = async (decision: Decision) => {
    const local: Issue[] = [];
    if (decision === 'pass' && checked.length < checklist.length) {
      local.push({ path: ['checked'], message: 'To pass, tick every checklist item. Otherwise return the task with a comment.' });
    }
    if (decision === 'fail' && !comment.trim()) local.push({ path: ['comment'], message: 'Say what the worker should fix' });
    setIssues(local);
    if (local.length) return;

    setBusy(decision);
    try {
      const res = await api<ReviewResponse>(`/api/projects/${project.id}/review/tasks/${task.id}`, {
        body: { round: last.round, decision, checked, comment },
      });
      guard.release();
      notifications.show({
        color: decision === 'pass' ? 'green' : 'orange',
        message: `Task #${task.id} ${decision === 'pass' ? 'passed' : `returned to ${task.workerName}`}.${res.next ? ' Here is the next one.' : ' Nothing else is waiting.'}`,
      });
      navigate(res.next ? `/p/${project.id}/review/tasks/${res.next}` : `/p/${project.id}/review`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setConflict(err);
      else if (err instanceof ApiError && err.status === 422) setIssues(err.issues ?? []);
      else notifications.show({ color: 'red', title: 'Review not saved', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  };

  const form = canReview ? (
    <Stack gap="sm" data-testid="review-form">
      <Divider label="Your review" labelPosition="left" />
      <Checkbox.Group
        label="Checklist"
        description="Tick each item this answer gets right."
        value={checked.map(String)}
        onChange={(values) => {
          setChecked(values.map(Number).sort((a, b) => a - b));
          setIssues((prev) => prev.filter((i) => i.path[0] !== 'checked'));
        }}
        error={errorAt(issues, ['checked'])}
      >
        <Stack gap={6} mt={6}>
          {checklist.map((item, i) => (
            <Checkbox key={item} value={String(i)} label={item} data-testid={`check-${i}`} />
          ))}
        </Stack>
      </Checkbox.Group>
      <Textarea
        label="Comment for the worker"
        description="Needed to return the task."
        autosize
        minRows={2}
        maxRows={8}
        value={comment}
        onChange={(event) => {
          setComment(event.currentTarget.value);
          setIssues((prev) => prev.filter((i) => i.path[0] !== 'comment'));
        }}
        error={errorAt(issues, ['comment'])}
        data-testid="review-comment-input"
      />
      <Group justify="flex-end" gap="sm">
        <Button color="red" variant="light" loading={busy === 'fail'} disabled={busy !== null || conflict !== null} onClick={() => void send('fail')} data-testid="review-return">
          Return to worker
        </Button>
        <Button color="green" loading={busy === 'pass'} disabled={busy !== null || conflict !== null} onClick={() => void send('pass')} data-testid="review-pass">
          Pass
        </Button>
      </Group>
    </Stack>
  ) : null;

  const shownRound = rounds.find((r) => r.round === shown) ?? last;
  return (
    <Stack gap="md">
      <Group justify="space-between">
        <TaskHeading id={task.id} itemId={detail.item.id} status={task.status} round={task.round} />
        <Anchor component={Link} to={`/p/${project.id}/review`} size="sm">
          Back to the review queue
        </Anchor>
      </Group>
      <Text size="sm" c="dimmed">
        Submitted by {task.workerName}. You are reviewing round {last.round}.
      </Text>
      {conflict && (
        <Alert color="orange" title="Review not saved" data-testid="review-conflict">
          <Stack gap="xs" align="flex-start">
            <Text size="sm">{conflict.message}</Text>
            <Button size="xs" variant="light" color="orange" onClick={onReload}>
              Reload the task
            </Button>
          </Stack>
        </Alert>
      )}
      {task.status !== 'submitted' && (
        <Alert color="gray" title="Not waiting for review">
          This task is {task.status === 'passed' ? 'passed' : task.status === 'returned' ? 'back with the worker' : task.status}. You can look but not review it.
        </Alert>
      )}
      {last.review && task.status !== 'submitted' && <ReviewNote round={last} />}
      {rounds.length > 1 && <RoundHistory rounds={rounds} picked={shown} onPick={setShown} />}
      {changed && shown === last.round && (
        <Alert color="blue" variant="light" data-testid="changed-since">
          {changed.length
            ? `Changed since round ${previous!.round}: ${changed.join(', ')}.`
            : `Nothing changed since round ${previous!.round}.`}
        </Alert>
      )}
      <Instructions text={definition.instructions} />
      <Workspace definition={definition} item={detail.item} media={detail.media} value={shownRound.result} actions={form} />
    </Stack>
  );
}
