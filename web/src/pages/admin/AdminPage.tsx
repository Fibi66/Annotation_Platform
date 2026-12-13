import { Tabs } from '@mantine/core';
import { useSearchParams } from 'react-router';
import { RoleGate, useProject } from '../../project';
import { DefinitionTab } from './DefinitionTab';
import { OverviewTab } from './OverviewTab';
import { TasksTab } from './TasksTab';

/** The admin's project page: Overview, Tasks and Definition tabs. */
export function AdminPage() {
  const { project } = useProject();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'overview';

  return (
    <RoleGate role="admin">
      <Tabs value={tab} onChange={(value) => setParams(value && value !== 'overview' ? { tab: value } : {})} keepMounted={false}>
        <Tabs.List mb="md">
          <Tabs.Tab value="overview">Overview</Tabs.Tab>
          <Tabs.Tab value="tasks">Tasks</Tabs.Tab>
          <Tabs.Tab value="definition" data-testid="tab-definition">
            Definition
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="overview">
          <OverviewTab projectId={project.id} />
        </Tabs.Panel>
        <Tabs.Panel value="tasks">
          <TasksTab projectId={project.id} />
        </Tabs.Panel>
        <Tabs.Panel value="definition">
          <DefinitionTab projectId={project.id} />
        </Tabs.Panel>
      </Tabs>
    </RoleGate>
  );
}
