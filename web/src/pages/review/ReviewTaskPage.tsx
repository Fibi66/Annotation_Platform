import { Button, Checkbox, Group, Stack, Textarea, Tooltip } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconGitCompare, IconInbox, IconRefresh } from '@tabler/icons-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { Annotation, Region } from '../../../../shared/annotation/schema';
import type { Decision, Issue, ReviewResponse, TaskDetail } from '../../../../shared/api';
import { isRegionControl, type RegionControlDef } from '../../../../shared/controls';
import type { ProjectDefinition } from '../../../../shared/definition/schema';
import { api, ApiError } from '../../api';
import { TaskLoader } from '../../components/TaskLoader';
import { AnswerHead, Guidelines, Notice, ReviewNote, roundFact, TaskHeader } from '../../components/TaskBits';
import { EmptyState } from '../../components/ui';
import { useLeaveGuard } from '../../leave-guard';
import { RoleGate, useProject } from '../../project';
import { regionNouns } from '../../regions';
import { sameJson } from '../../util';
import { errorAt } from '../../workspace/issues';
import { OptionalTag, Step, Steps, type StepState } from '../../workspace/Steps';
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
  return (
    <RoleGate role="reviewer">
      <TaskLoader backTo={`/p/${project.id}/review`} backLabel="To review">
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
  const last = rounds.at(-1);
  const previous = rounds.at(-2);
  const [shown, setShown] = useState(last?.round ?? 0);
  const canReview = task.status === 'submitted' && last !== undefined;
  const checklist = definition.review.checklist;
  const [checked, setChecked] = useState<number[]>([]);
  const [comment, setComment] = useState('');
  const [issues, setIssues] = useState<Issue[]>([]);
  const [conflict, setConflict] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState<Decision | null>(null);
  const guard = useLeaveGuard(canReview && (checked.length > 0 || comment.trim() !== ''));
  const worker = task.workerName?.split(' ')[0] ?? 'the worker';
  const allChecked = checked.length === checklist.length;
  const written = comment.trim() !== '';

  const send = async (decision: Decision) => {
    if (!last) return;
    if (decision === 'fail' && !written) {
      setIssues([{ path: ['comment'], message: `Say what ${worker} should fix` }]);
      return;
    }
    setIssues([]);
    setBusy(decision);
    try {
      const res = await api<ReviewResponse>(`/api/projects/${project.id}/review/tasks/${task.id}`, {
        body: { round: last.round, decision, checked, comment },
      });
      guard.release();
      notifications.show({
        color: decision === 'pass' ? 'green' : 'orange',
        message: `Task #${task.id} ${decision === 'pass' ? 'passed' : `returned to ${worker}`}.${res.next ? '' : ' Nothing else to review.'}`,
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

  // Tick everything to pass; anything left unticked means a comment and a return.
  const checklistState: StepState = errorAt(issues, ['checked']) ? 'error' : allChecked ? 'done' : written ? 'todo' : 'current';
  const commentState: StepState = errorAt(issues, ['comment'])
    ? 'error'
    : written
      ? 'done'
      : allChecked
        ? 'optional'
        : checked.length > 0
          ? 'current'
          : 'todo';
  const changed = previous && last ? changedControls(definition, previous.result, last.result) : null;

  const aside = canReview ? (
    <>
      {conflict && (
        <Notice tone="warning" icon={<IconRefresh size={16} stroke={2} />} title="Review not saved" testId="review-conflict">
          <p className="notice-text">{conflict.message}</p>
          <Button size="xs" variant="default" onClick={onReload}>
            Reload the task
          </Button>
        </Notice>
      )}
      {previous && <ReviewNote round={previous} />}
      {changed && (
        <div className="notice" data-tone="info" data-testid="changed-since">
          <div className="notice-head">
            <IconGitCompare size={16} stroke={2} />
            <span>
              {changed.length
                ? `Changed since round ${previous!.round}: ${changed.join(', ')}.`
                : `Nothing changed since round ${previous!.round}.`}
            </span>
          </div>
        </div>
      )}
      <Steps>
        <Step
          n={1}
          state={checklistState}
          title="Tick what the answer gets right"
          meta={
            <span className="step-count tnum">
              {checked.length}/{checklist.length}
            </span>
          }
        >
          <Checkbox.Group
            value={checked.map(String)}
            onChange={(values) => {
              setChecked(values.map(Number).sort((a, b) => a - b));
              // A new tick can change the decision, so the old complaints go.
              setIssues([]);
            }}
            error={errorAt(issues, ['checked'])}
            aria-label="Checklist"
            data-testid="checklist"
          >
            <Stack gap={10}>
              {checklist.map((item, i) => (
                <Checkbox key={item} value={String(i)} label={item} data-testid={`check-${i}`} />
              ))}
            </Stack>
          </Checkbox.Group>
        </Step>
        <Step n={2} state={commentState} title={`Comment for ${worker}`} meta={allChecked ? <OptionalTag /> : null}>
          <Textarea
            aria-label={`Comment for ${worker}`}
            placeholder={`What should ${worker} fix?`}
            autosize
            minRows={3}
            maxRows={8}
            value={comment}
            onChange={(event) => {
              setComment(event.currentTarget.value);
              setIssues((prev) => prev.filter((i) => i.path[0] !== 'comment'));
            }}
            error={errorAt(issues, ['comment'])}
            data-testid="review-comment-input"
          />
        </Step>
      </Steps>
      <div className="panel-footer" data-testid="review-form">
        <Group grow gap="sm">
          <Button
            size="md"
            variant="default"
            className="button-return"
            loading={busy === 'fail'}
            disabled={busy !== null || conflict !== null}
            onClick={() => void send('fail')}
            data-testid="review-return"
          >
            Return to {worker}
          </Button>
          {/* Looks disabled until every item is ticked, but still takes the pointer so the tooltip can say why. */}
          <Tooltip label="Tick every item to pass" disabled={allChecked}>
            <Button
              size="md"
              color="green"
              loading={busy === 'pass'}
              disabled={busy !== null || conflict !== null}
              data-disabled={!allChecked || undefined}
              aria-disabled={!allChecked || undefined}
              onClick={() => (allChecked ? void send('pass') : setIssues([{ path: ['checked'], message: 'Tick every item to pass' }]))}
              data-testid="review-pass"
            >
              Pass
            </Button>
          </Tooltip>
        </Group>
      </div>
    </>
  ) : last?.review ? (
    <ReviewNote round={last} />
  ) : (
    <EmptyState icon={IconInbox} title="Nothing to review" compact />
  );

  const shownRound = rounds.find((r) => r.round === shown) ?? last;
  return (
    <div className="task-page">
      <TaskHeader
        id={task.id}
        status={task.status}
        facts={[<span className="mono">{detail.item.id}</span>, roundFact(task.round), task.workerName && `by ${task.workerName}`]}
        actions={<Guidelines text={definition.instructions} />}
      />
      <Workspace
        definition={definition}
        item={detail.item}
        media={detail.media}
        value={shownRound?.result ?? {}}
        aside={aside}
        answerHead={<AnswerHead rounds={rounds} shown={shown} onShow={setShown} />}
      />
    </div>
  );
}
