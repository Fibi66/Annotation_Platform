import { Button, Card, Group, List, Text, Timeline } from '@mantine/core';
import type { RoundRecord, TaskEvent } from '../../../shared/api';
import { formatTime, statusLabel } from '../labels';
import { useSession } from '../session';

/** Every submitted round with its review. With onPick, each round's answer can be opened. */
export function RoundHistory({ rounds, picked, onPick }: { rounds: RoundRecord[]; picked?: number; onPick?: (round: number) => void }) {
  if (!rounds.length) return null;
  return (
    <Card withBorder padding="md" data-testid="round-history">
      <Text size="xs" tt="uppercase" fw={700} c="dimmed" mb="sm">
        Rounds
      </Text>
      <Timeline active={rounds.length - 1} bulletSize={16} lineWidth={2}>
        {rounds.map((r) => {
          const review = r.review;
          const color = review ? (review.decision === 'pass' ? 'green' : 'red') : 'yellow';
          return (
            <Timeline.Item
              key={r.round}
              color={color}
              title={
                <Group gap="xs" justify="space-between" wrap="nowrap">
                  <Text size="sm" fw={600}>
                    Round {r.round} · {r.workerName} · {formatTime(r.submittedAt)}
                  </Text>
                  {onPick && (
                    <Button
                      size="compact-xs"
                      variant={picked === r.round ? 'filled' : 'light'}
                      onClick={() => onPick(r.round)}
                      data-testid={`show-round-${r.round}`}
                    >
                      {picked === r.round ? 'Shown below' : 'Show this answer'}
                    </Button>
                  )}
                </Group>
              }
            >
              {review ? (
                <>
                  <Text size="sm" c={color}>
                    {review.decision === 'pass' ? 'Passed' : 'Returned'} by {review.reviewerName} · {formatTime(review.createdAt)}
                  </Text>
                  {review.comment && (
                    <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                      “{review.comment}”
                    </Text>
                  )}
                  {review.failedChecks.length > 0 && (
                    <List size="xs" c="dimmed">
                      {review.failedChecks.map((check) => (
                        <List.Item key={check}>Not met: {check}</List.Item>
                      ))}
                    </List>
                  )}
                </>
              ) : (
                <Text size="sm" c="dimmed">
                  Waiting for review
                </Text>
              )}
            </Timeline.Item>
          );
        })}
      </Timeline>
    </Card>
  );
}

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

/** The audit trail of one task: who did what, when. */
export function EventTimeline({ events }: { events: TaskEvent[] }) {
  const { users } = useSession();
  const nameOf = (id: string) => users.find((u) => u.id === id)?.name ?? id;
  return (
    <Card withBorder padding="md" data-testid="event-timeline">
      <Text size="xs" tt="uppercase" fw={700} c="dimmed" mb="sm">
        Activity
      </Text>
      <Timeline active={events.length - 1} bulletSize={12} lineWidth={2}>
        {events.map((event, i) => (
          <Timeline.Item key={i} title={<Text size="sm">{describeEvent(event, nameOf)}</Text>}>
            <Text size="xs" c="dimmed">
              {formatTime(event.at)}
            </Text>
          </Timeline.Item>
        ))}
      </Timeline>
    </Card>
  );
}
