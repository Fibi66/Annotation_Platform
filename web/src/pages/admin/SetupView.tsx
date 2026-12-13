import { Alert, Avatar, Button, Checkbox, Group, Stack, Stepper, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconArrowRight, IconChartBar, IconCircleCheckFilled, IconDatabaseImport, IconFile, IconUserPlus } from '@tabler/icons-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { AssignResult, CreateTasksResult, ImportResult, Member, Overview, TaskListResponse } from '../../../../shared/api';
import { api, ApiError } from '../../api';
import { useMyProjects } from '../../components/Shell';
import { initials, roleIcon, roleLabel } from '../../labels';
import { useProject } from '../../project';
import { plural } from '../../util';
import { setupState, viewPath, type SetupCounts } from '../../views';

export const setupCounts = (o: Overview): SetupCounts => ({
  imported: o.data.imported,
  notImported: o.data.notImported,
  withoutTask: o.data.withoutTask,
  total: o.total,
  unassigned: o.counts.unassigned,
});

/** `n` tasks split as evenly as possible, the first ones one bigger. */
function shares(n: number, ways: number): number[] {
  return Array.from({ length: ways }, (_, i) => Math.floor(n / ways) + (i < n % ways ? 1 : 0));
}

function failed(err: unknown) {
  notifications.show({ color: 'red', title: 'That did not work', message: err instanceof ApiError ? err.message : String(err) });
}

function StepBody({ children, action }: { children: ReactNode; action: ReactNode }) {
  return (
    <div className="setup-body">
      <div className="setup-content">{children}</div>
      <div className="setup-action">{action}</div>
    </div>
  );
}

function People({ members }: { members: Member[] }) {
  return (
    <Avatar.Group spacing={6}>
      {members.map((m) => (
        <Avatar key={m.id} size={32} radius="xl" color="ink" variant="light" title={m.name}>
          {initials(m.name)}
        </Avatar>
      ))}
    </Avatar.Group>
  );
}

/** Who picks the work up next: workers label, reviewers check. */
function Handoff({ members }: { members: Member[] }) {
  const stage = (role: 'worker' | 'reviewer') => {
    const people = members.filter((m) => m.role === role);
    const Glyph = roleIcon(role);
    return (
      <div className="handoff-stage" data-testid={`handoff-${role}`}>
        <People members={people} />
        <div>
          <Group gap={6} wrap="nowrap">
            <Glyph size={14} stroke={2} />
            <Text size="sm" fw={600}>
              {roleLabel(role)}
              {people.length === 1 ? '' : 's'}
            </Text>
          </Group>
          <Text size="sm" c="dimmed">
            {people.map((p) => p.name).join(', ') || '—'}
          </Text>
        </div>
      </div>
    );
  };
  return (
    <div className="handoff">
      {stage('worker')}
      <IconArrowRight size={18} color="var(--mute)" />
      {stage('reviewer')}
    </div>
  );
}

/**
 * Setting a project up, one step at a time: import the data file (which also
 * makes a task per item), then hand the tasks to workers.
 */
export function SetupView({ overview, reload }: { overview: Overview; reload: () => void }) {
  const { project, members } = useProject();
  const portal = useMyProjects();
  const base = `/api/projects/${project.id}/admin`;
  const state = setupState(setupCounts(overview));
  const file = overview.data;
  const workers = members.filter((m) => m.role === 'worker');
  const [picked, setPicked] = useState<string[]>(() => workers.map((w) => w.id));
  const [busy, setBusy] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);

  const done = () => {
    reload();
    portal.reload();
  };

  const importData = async () => {
    setBusy(true);
    try {
      if (file.notImported > 0) setImportResult(await api<ImportResult>(`${base}/import`, { method: 'POST' }));
      await api<CreateTasksResult>(`${base}/tasks`, { method: 'POST' });
      done();
    } catch (err) {
      failed(err);
    } finally {
      setBusy(false);
    }
  };

  const chosen = workers.filter((w) => picked.includes(w.id));
  const split = shares(overview.counts.unassigned, chosen.length);

  const assign = async () => {
    setBusy(true);
    try {
      const { tasks } = await api<TaskListResponse>(`${base}/tasks?status=unassigned`);
      const ids = tasks.map((t) => t.id).sort((a, b) => a - b);
      const parts = shares(ids.length, chosen.length);
      let from = 0;
      const skipped: AssignResult['skipped'] = [];
      for (const [i, worker] of chosen.entries()) {
        const taskIds = ids.slice(from, from + parts[i]);
        from += parts[i];
        if (!taskIds.length) continue;
        const result = await api<AssignResult>(`${base}/assign`, { body: { taskIds, workerId: worker.id } });
        skipped.push(...result.skipped);
      }
      if (skipped.length) {
        notifications.show({ color: 'yellow', message: `${plural(skipped.length, 'task')} could not be assigned: ${skipped[0].reason}` });
      }
      done();
    } catch (err) {
      failed(err);
    } finally {
      setBusy(false);
    }
  };

  const nextProject = portal.data?.projects.find(
    (p) => p.id !== project.id && p.todo.role === 'admin' && !setupState(p.todo).complete,
  );
  const toImport = file.notImported || file.withoutTask;

  return (
    <section className="section-card setup" data-testid="setup">
      {file.fileError && (
        <Alert color="red" variant="light" m="md" mb={0} data-testid="file-error">
          {file.file}: {file.fileError}
        </Alert>
      )}
      {importResult && importResult.problems.length > 0 && (
        <Alert color="yellow" variant="light" m="md" mb={0} withCloseButton onClose={() => setImportResult(null)} data-testid="import-result">
          <Text size="sm" fw={600} mb={4}>
            {plural(importResult.problems.length, 'item')} not imported
          </Text>
          {importResult.problems.map((p) => (
            <Text size="sm" key={p.index}>
              Item {p.index}
              {p.id ? ` (${p.id})` : ''}: {p.reason}
            </Text>
          ))}
        </Alert>
      )}

      <Stepper active={state.step} size="sm" allowNextStepsSelect={false} className="setup-stepper">
        <Stepper.Step
          label="Import data"
          description={file.inFile ? plural(file.inFile, 'item') : undefined}
          icon={<IconDatabaseImport size={18} />}
          loading={busy && state.step === 0}
          data-testid="step-data"
        >
          <StepBody
            action={
              <Button size="md" onClick={() => void importData()} loading={busy} disabled={!toImport} rightSection={<IconArrowRight size={18} />} data-testid="import">
                {file.notImported ? `Import ${plural(file.notImported, 'item')}` : `Create ${plural(file.withoutTask, 'task')}`}
              </Button>
            }
          >
            <Group gap="sm" wrap="nowrap">
              <span className="file-tile">
                <IconFile size={18} stroke={1.75} />
              </span>
              <div style={{ minWidth: 0 }}>
                <Text fw={600} className="mono" truncate data-testid="data-file">
                  {file.file}
                </Text>
                <Text size="sm" c="dimmed" data-testid="not-imported">
                  {plural(file.inFile, 'item')}
                  {file.imported ? ` · ${file.imported} imported` : ''}
                  {file.problems ? ` · ${file.problems} with problems` : ''}
                </Text>
              </div>
            </Group>
          </StepBody>
        </Stepper.Step>

        <Stepper.Step
          label="Assign workers"
          description={overview.total ? plural(overview.total, 'task') : undefined}
          icon={<IconUserPlus size={18} />}
          loading={busy && state.step === 1}
          data-testid="step-assign"
        >
          <StepBody
            action={
              <Button
                size="md"
                onClick={() => void assign()}
                loading={busy}
                disabled={!chosen.length || !overview.counts.unassigned}
                rightSection={<IconArrowRight size={18} />}
                data-testid="assign-all"
              >
                Assign {plural(overview.counts.unassigned, 'task')}
              </Button>
            }
          >
            {workers.length ? (
              <Stack gap={0} className="pick-list" data-testid="pick-workers">
                {workers.map((w) => {
                  const at = chosen.findIndex((c) => c.id === w.id);
                  return (
                    <label key={w.id} className="pick-row" data-checked={at >= 0 || undefined}>
                      <Checkbox
                        checked={at >= 0}
                        onChange={(e) => {
                          const on = e.currentTarget.checked;
                          setPicked((prev) => (on ? [...prev, w.id] : prev.filter((id) => id !== w.id)));
                        }}
                        aria-label={w.name}
                        data-testid={`pick-${w.id}`}
                      />
                      <Avatar size={28} radius="xl" color="ink" variant="light">
                        {initials(w.name)}
                      </Avatar>
                      <Text size="sm" fw={500} style={{ flex: 1 }}>
                        {w.name}
                      </Text>
                      <Text size="sm" c="dimmed" className="tnum" data-testid={`share-${w.id}`}>
                        {at >= 0 ? plural(split[at], 'task') : '—'}
                      </Text>
                    </label>
                  );
                })}
              </Stack>
            ) : (
              <Text c="dimmed" data-testid="no-workers">
                No workers in <span className="mono">members.worker</span>
              </Text>
            )}
          </StepBody>
        </Stepper.Step>

        <Stepper.Completed>
          <StepBody
            action={
              <Group gap="sm">
                <Button
                  component={Link}
                  to={viewPath(project.id, 'admin', 'progress')}
                  size="md"
                  variant={nextProject ? 'default' : 'filled'}
                  leftSection={<IconChartBar size={18} />}
                  data-testid="open-progress"
                >
                  Progress
                </Button>
                {nextProject && (
                  <Button
                    component={Link}
                    to={viewPath(nextProject.id, 'admin', 'setup')}
                    size="md"
                    rightSection={<IconArrowRight size={18} />}
                    data-testid="next-setup"
                  >
                    Set up {nextProject.name}
                  </Button>
                )}
              </Group>
            }
          >
            <Group gap="sm" mb="lg" wrap="nowrap">
              <IconCircleCheckFilled size={28} color="var(--mantine-color-green-7)" />
              <Text fw={600} size="lg" data-testid="setup-done">
                {plural(overview.total, 'task')} assigned
              </Text>
            </Group>
            <Handoff members={members} />
          </StepBody>
        </Stepper.Completed>
      </Stepper>
    </section>
  );
}
