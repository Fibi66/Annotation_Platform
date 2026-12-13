import { Button, Skeleton } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import type { TaskDetail } from '../../../shared/api';
import { useApi } from '../api';
import { useProject } from '../project';
import { EmptyState, Page } from './ui';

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
      <Page>
        <EmptyState
          icon={IconAlertTriangle}
          title="Cannot open this task"
          actions={
            <Button component={Link} to={backTo} variant="default">
              {backLabel}
            </Button>
          }
          testId="task-error"
        >
          {error.message}
        </EmptyState>
      </Page>
    );
  }
  // Never show the previous task under the new address, even for one frame.
  if (!data || String(data.task.id) !== tid) {
    return (
      <div className="task-page">
        <Skeleton height={28} width={260} radius="sm" mb="md" />
        <div className="workspace">
          <Skeleton height={420} radius="md" />
          <Skeleton height={420} radius="md" />
        </div>
      </div>
    );
  }
  const again = () => {
    setReloads((n) => n + 1);
    reload();
  };
  return <>{children(data, again, `${data.task.id}:${data.task.round}:${data.task.status}:${reloads}`)}</>;
}
