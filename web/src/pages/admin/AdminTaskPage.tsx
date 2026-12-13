import { Alert, Anchor, Grid, Group, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { Link } from 'react-router';
import type { TaskDetail } from '../../../../shared/api';
import { EventTimeline, RoundHistory } from '../../components/History';
import { TaskLoader } from '../../components/TaskLoader';
import { TaskHeading } from '../../components/TaskBits';
import { RoleGate, useProject } from '../../project';
import { Workspace } from '../../workspace/Workspace';

/** One task as the admin sees it: every round, every review, and the activity log. */
export function AdminTaskPage() {
  const { project } = useProject();
  const back = `/p/${project.id}/admin?tab=tasks`;
  return (
    <RoleGate role="admin">
      <TaskLoader backTo={back} backLabel="Back to tasks">
        {(detail, _reload, key) => <AdminTask key={key} detail={detail} back={back} />}
      </TaskLoader>
    </RoleGate>
  );
}

function AdminTask({ detail, back }: { detail: TaskDetail; back: string }) {
  const { project } = useProject();
  const { task, rounds } = detail;
  const [shown, setShown] = useState(rounds.at(-1)?.round ?? 0);
  const round = rounds.find((r) => r.round === shown);

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <TaskHeading id={task.id} itemId={detail.item.id} status={task.status} round={task.round} />
        <Anchor component={Link} to={back} size="sm">
          Back to tasks
        </Anchor>
      </Group>
      <Text size="sm" c="dimmed">
        {task.workerName ? `Worker: ${task.workerName}` : 'Not assigned yet'}
      </Text>
      <Grid gap="lg">
        <Grid.Col span={{ base: 12, md: 7 }}>
          {rounds.length ? (
            <RoundHistory rounds={rounds} picked={shown} onPick={setShown} />
          ) : (
            <Alert color="gray">Nothing submitted yet.</Alert>
          )}
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 5 }}>{detail.events && <EventTimeline events={detail.events} />}</Grid.Col>
      </Grid>
      {round && (
        <Text size="sm" fw={600}>
          Answer in round {round.round}
        </Text>
      )}
      <Workspace definition={project.definition} item={detail.item} media={detail.media} value={round?.result ?? {}} />
    </Stack>
  );
}
