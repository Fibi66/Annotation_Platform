import type { TaskEvent, TaskStatus } from '../../../shared/api';
import { formatTime, statusColor, statusLabel } from '../labels';
import { useProject } from '../project';

function describeEvent(event: TaskEvent, nameOf: (id: string) => string): string {
  const detail = (event.detail ?? {}) as Record<string, unknown>;
  switch (event.type) {
    case 'created':
      return `Created by ${event.actorName}`;
    case 'assigned':
      return `Assigned to ${nameOf(String(detail.workerId))} by ${event.actorName}`;
    case 'reassigned':
      return `Moved from ${nameOf(String(detail.previousWorkerId))} to ${nameOf(String(detail.workerId))} by ${event.actorName}`;
    case 'submitted':
      return `Round ${String(detail.round)} submitted by ${event.actorName}`;
    case 'passed':
      return `Round ${String(detail.round)} passed by ${event.actorName}`;
    case 'returned':
      return `Round ${String(detail.round)} returned by ${event.actorName}`;
    default:
      return `${event.type} by ${event.actorName}${event.to ? ` → ${statusLabel(event.to)}` : ''}`;
  }
}

/** The status each kind of event leads to, for its dot. */
const EVENT_STATUS: Record<string, TaskStatus> = {
  created: 'unassigned',
  assigned: 'assigned',
  reassigned: 'assigned',
  submitted: 'submitted',
  passed: 'passed',
  returned: 'returned',
};

/** The audit trail of one task: who did what, when. */
export function EventTimeline({ events }: { events: TaskEvent[] }) {
  const { members } = useProject();
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? id;
  return (
    <section className="panel-section" data-testid="event-timeline">
      <div className="panel-label">Activity</div>
      <ol className="events">
        {events.map((event, i) => {
          const status = EVENT_STATUS[event.type] ?? event.to;
          return (
            <li key={i} className="event">
              <span className="event-dot" style={{ background: status ? statusColor(status) : undefined }} />
              <span className="event-text">{describeEvent(event, nameOf)}</span>
              <span className="event-time">{formatTime(event.at)}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
