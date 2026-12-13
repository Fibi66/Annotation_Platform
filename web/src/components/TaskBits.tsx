import { Alert, Badge, Card, Group, List, Spoiler, Text } from '@mantine/core';
import type { RoundRecord, TaskStatus } from '../../../shared/api';
import { formatTime, statusColor, statusLabel } from '../labels';

/** The project's instructions, folded after a few lines. */
export function Instructions({ text }: { text?: string }) {
  if (!text?.trim()) return null;
  return (
    <Card withBorder padding="md" data-testid="instructions">
      <Text size="xs" tt="uppercase" fw={700} c="dimmed" mb={4}>
        Instructions
      </Text>
      <Spoiler maxHeight={61} showLabel="Show all" hideLabel="Show less">
        <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
          {text.trim()}
        </Text>
      </Spoiler>
    </Card>
  );
}

export function StatusBadge({ status }: { status: TaskStatus }) {
  return (
    <Badge color={statusColor(status)} variant="light" style={{ flex: 'none' }} data-testid="task-status">
      {statusLabel(status)}
    </Badge>
  );
}

/** A reviewer's decision on one round: the comment and the checklist items not met. */
export function ReviewNote({ round, title }: { round: RoundRecord; title?: string }) {
  const review = round.review;
  if (!review) return null;
  const passed = review.decision === 'pass';
  return (
    <Alert
      color={passed ? 'green' : 'red'}
      variant="light"
      title={title ?? `${passed ? 'Passed' : 'Returned'} by ${review.reviewerName} · round ${round.round} · ${formatTime(review.createdAt)}`}
      data-testid={passed ? 'review-pass' : 'review-fail'}
    >
      {review.comment && (
        <Text size="sm" style={{ whiteSpace: 'pre-wrap' }} data-testid="review-comment">
          {review.comment}
        </Text>
      )}
      {review.failedChecks.length > 0 && (
        <>
          <Text size="sm" fw={600} mt="xs">
            Not met:
          </Text>
          <List size="sm" data-testid="failed-checks">
            {review.failedChecks.map((check) => (
              <List.Item key={check}>{check}</List.Item>
            ))}
          </List>
        </>
      )}
    </Alert>
  );
}

/** "Task #3 · item median" with its status. */
export function TaskHeading({ id, itemId, status, round }: { id: number; itemId: string; status: TaskStatus; round: number }) {
  return (
    <Group gap="sm">
      <Text fw={700} size="lg">
        Task #{id}
      </Text>
      <Text c="dimmed" size="sm">
        item {itemId}
      </Text>
      <StatusBadge status={status} />
      {round > 0 && (
        <Badge variant="outline" color="gray">
          {round} {round === 1 ? 'round' : 'rounds'} submitted
        </Badge>
      )}
    </Group>
  );
}
