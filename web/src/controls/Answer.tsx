import type { ReactNode } from 'react';

/** A value as read back, not edited: its title (unless a step shows it) and the answer. */
export function Answer({ title, empty, children, testId }: { title?: string; empty: boolean; children: ReactNode; testId: string }) {
  return (
    <div className="answer" data-testid={testId}>
      {title && <div className="answer-title">{title}</div>}
      {empty ? <span className="answer-empty">No answer</span> : children}
    </div>
  );
}
