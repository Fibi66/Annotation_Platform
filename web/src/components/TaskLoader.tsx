import { Alert, Button, Center, Loader, Stack, Text } from '@mantine/core';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import type { TaskDetail } from '../../../shared/api';
import { useApi } from '../api';
import { useProject } from '../project';

/**
 * Loads the task in :tid and renders `children` with it. `editorKey` changes
 * when the task moves on (new round, new status) or is reloaded, so editors
 * keyed by it start fresh.
 */
export function TaskLoader({
  backTo,
  backLabel,
  children,
}: {
  backTo: string;
  backLabel: string;
  children: (detail: TaskDetail, reload: () => void, editorKey: string) => ReactNode;
}) {
  const { project } = useProject();
  const { tid } = useParams();
  const { data, error, reload } = useApi<TaskDetail>(`/api/projects/${project.id}/tasks/${tid}`);
  const [reloads, setReloads] = useState(0);

  if (error) {
    return (
      <Alert color="red" title="Cannot open this task">
        <Stack gap="xs" align="flex-start">
          <Text size="sm">{error.message}</Text>
          <Button component={Link} to={backTo} variant="light" size="xs">
            {backLabel}
          </Button>
        </Stack>
      </Alert>
    );
  }
  // Never show the previous task under the new address, even for one frame.
  if (!data || String(data.task.id) !== tid) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    );
  }
  const again = () => {
    setReloads((n) => n + 1);
    reload();
  };
  return <>{children(data, again, `${data.task.id}:${data.task.round}:${data.task.status}:${reloads}`)}</>;
}
