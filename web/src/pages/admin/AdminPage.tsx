import { Alert } from '@mantine/core';
import { useEffect, useRef } from 'react';
import type { Overview } from '../../../../shared/api';
import { useApi } from '../../api';
import { Page, PageSkeleton } from '../../components/ui';
import { ProjectHeader, RoleGate, useProject } from '../../project';
import { ADMIN_VIEWS, setupState, useView } from '../../views';
import { DefinitionView } from './DefinitionView';
import { ProgressView } from './ProgressView';
import { setupCounts, SetupView } from './SetupView';
import { TasksView } from './TasksView';

/** The admin's project page. The sidebar picks the view; an unfinished setup comes first. */
export function AdminPage() {
  return (
    <RoleGate role="admin">
      <Admin />
    </RoleGate>
  );
}

function Admin() {
  const { project } = useProject();
  const overview = useApi<Overview>(`/api/projects/${project.id}/admin/overview`);
  const setup = overview.data ? setupState(setupCounts(overview.data)) : null;
  const view = useView(ADMIN_VIEWS, setup ? (setup.complete ? 'progress' : 'setup') : overview.error ? 'progress' : null);
  const needsOverview = view === 'setup' || view === 'progress';

  // Counts change in the other views (assigning in Tasks): look again when coming back.
  const seen = useRef(view);
  const { reload } = overview;
  useEffect(() => {
    if (seen.current && seen.current !== view) reload();
    seen.current = view;
  }, [view, reload]);

  if (!view || (needsOverview && !overview.data && !overview.error)) return <PageSkeleton />;

  return (
    <Page>
      <ProjectHeader />
      <div className="view-stack">
        {needsOverview && overview.error && (
          <Alert color="red" variant="light">
            {overview.error.message}
          </Alert>
        )}
        {view === 'setup' && overview.data && <SetupView overview={overview.data} reload={overview.reload} />}
        {view === 'progress' && overview.data && <ProgressView overview={overview.data} />}
        {view === 'tasks' && <TasksView />}
        {view === 'definition' && <DefinitionView />}
      </div>
    </Page>
  );
}
