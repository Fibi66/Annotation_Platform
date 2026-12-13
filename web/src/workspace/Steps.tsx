import { IconCheck } from '@tabler/icons-react';
import type { ReactNode } from 'react';

/**
 * todo: not answered yet; current: the first of those, where to go next;
 * done: answered; error: the check found a problem here; optional: may stay empty.
 */
export type StepState = 'todo' | 'current' | 'done' | 'error' | 'optional';

/** Numbered steps, read top to bottom like a form. */
export function Steps({ children }: { children: ReactNode }) {
  return <ol className="steps">{children}</ol>;
}

/** One step: a number that turns into a tick once the step is answered, its title, and what to fill in. */
export function Step({
  n,
  state,
  title,
  meta,
  hint,
  children,
  testId,
}: {
  n: number;
  state: StepState;
  title: ReactNode;
  /** Right of the title: a count, or "Optional". */
  meta?: ReactNode;
  hint?: ReactNode;
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <li className="step" data-state={state} data-testid={testId}>
      <span className="step-marker" aria-hidden>
        {state === 'done' ? <IconCheck size={13} stroke={3} /> : n}
      </span>
      <div className="step-main">
        <div className="step-head">
          <span className="step-title">{title}</span>
          {meta}
        </div>
        {hint && <div className="step-hint">{hint}</div>}
        {children && <div className="step-body">{children}</div>}
      </div>
    </li>
  );
}

export function OptionalTag() {
  return <span className="step-tag">Optional</span>;
}
