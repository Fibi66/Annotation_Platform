import { Button, Drawer, SegmentedControl, Title } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconArrowBackUp, IconBook2, IconCircleCheck, IconX } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import type { RoundRecord, TaskStatus } from '../../../shared/api';
import { formatTime } from '../labels';
import { StatusBadge } from './ui';

/** Title row of a task page: the task, its status, a few facts, and the page's buttons. */
export function TaskHeader({ id, status, facts, actions }: { id: number; status: TaskStatus; facts: ReactNode[]; actions?: ReactNode }) {
  return (
    <div className="task-header">
      <div className="task-heading">
        <Title order={1} className="task-title">
          Task #{id}
        </Title>
        <StatusBadge status={status} />
        <span className="task-facts">
          {facts.filter(Boolean).map((fact, i) => (
            <span key={i}>{fact}</span>
          ))}
        </span>
      </div>
      {actions && <div className="task-actions">{actions}</div>}
    </div>
  );
}

/** "Round 2", or nothing while there is only one round. */
export function roundFact(round: number): string | null {
  return round > 1 ? `Round ${round}` : null;
}

/**
 * The author's lines, with the lines broken mid-sentence joined back up: YAML
 * text is often wrapped by hand, and the drawer is narrower than the editor.
 */
export function guidelineLines(text: string): string[] {
  const lines: string[] = [];
  let open = false;
  for (const raw of text.trim().split('\n')) {
    const line = raw.trim();
    if (!line) {
      open = false;
      continue;
    }
    if (open && !/^([-*•]|\d+[.)])\s/.test(line)) lines[lines.length - 1] += ` ${line}`;
    else lines.push(line);
    open = !/[.!?:;]["')\]]?$/.test(line);
  }
  return lines;
}

/** The project's instructions, a click away. */
export function Guidelines({ text }: { text?: string }) {
  const [opened, { open, close }] = useDisclosure(false);
  if (!text?.trim()) return null;
  return (
    <>
      <Button variant="default" leftSection={<IconBook2 size={16} stroke={1.75} />} onClick={open} data-testid="guidelines">
        Guidelines
      </Button>
      <Drawer opened={opened} onClose={close} position="right" size={440} title="Guidelines">
        <div className="guidelines" data-testid="instructions">
          {guidelineLines(text).map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
      </Drawer>
    </>
  );
}

/** A reviewer's decision on one round: the comment and the checklist items not met. */
export function ReviewNote({ round, testId }: { round: RoundRecord; testId?: string }) {
  const review = round.review;
  if (!review) return null;
  const passed = review.decision === 'pass';
  const Glyph = passed ? IconCircleCheck : IconArrowBackUp;
  return (
    <div className="notice" data-tone={passed ? 'pass' : 'returned'} data-testid={testId ?? (passed ? 'note-pass' : 'note-fail')}>
      <div className="notice-head">
        <Glyph size={16} stroke={2} />
        <span>
          {passed ? 'Passed' : 'Returned'} by {review.reviewerName}
          <span className="notice-time">
            Round {round.round} · {formatTime(review.createdAt)}
          </span>
        </span>
      </div>
      {review.comment && (
        <p className="notice-quote" data-testid="review-comment">
          {review.comment}
        </p>
      )}
      {review.failedChecks.length > 0 && (
        <ul className="notice-checks" data-testid="failed-checks">
          {review.failedChecks.map((check) => (
            <li key={check}>
              <IconX size={13} stroke={2.5} />
              {check}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Title row of an answer read back under the item: who sent it and when, and
 * with more than one round, which round is shown. `withReview` adds the
 * review that round got.
 */
export function AnswerHead({
  rounds,
  shown,
  onShow,
  withReview = false,
}: {
  rounds: RoundRecord[];
  shown: number;
  onShow: (round: number) => void;
  withReview?: boolean;
}) {
  const round = rounds.find((r) => r.round === shown);
  return (
    <>
      <div className="answer-head">
        <span className="answer-head-title">Answer</span>
        {round && (
          <span className="answer-head-meta">
            {round.workerName} · {formatTime(round.submittedAt)}
          </span>
        )}
        {rounds.length > 1 && (
          <SegmentedControl
            size="xs"
            ml="auto"
            value={String(shown)}
            onChange={(next) => onShow(Number(next))}
            data={rounds.map((r) => ({ value: String(r.round), label: `Round ${r.round}` }))}
            aria-label="Round shown"
            data-testid="round-picker"
          />
        )}
      </div>
      {withReview && round?.review && (
        <div className="answer-note">
          <ReviewNote round={round} />
        </div>
      )}
    </>
  );
}

/** A short message at the top of the panel, with an optional button. */
export function Notice({
  tone,
  icon,
  title,
  children,
  testId,
}: {
  tone: 'error' | 'warning';
  icon: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <div className="notice" data-tone={tone} data-testid={testId}>
      <div className="notice-head">
        {icon}
        <span>{title}</span>
      </div>
      {children}
    </div>
  );
}
