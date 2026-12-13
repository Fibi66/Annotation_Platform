import { Alert, Button, Card, Grid, Group, List, Stack, Text } from '@mantine/core';
import { useEffect, useState, type ReactNode } from 'react';
import { perRegionControlsOf, regionControlFor, type Annotation, type Region } from '../../../shared/annotation/schema';
import type { Issue, TaskDetail } from '../../../shared/api';
import { isPerRegion, isRegionControl, type RegionControlDef, type ValueControlDef } from '../../../shared/controls';
import type { ProjectDefinition } from '../../../shared/definition/schema';
import { ValueControl } from '../controls';
import { ObjectView, type RegionEditing } from '../objects/ObjectView';
import { labelColor } from '../regions';
import { errorAt, formatPath, issuesUnder } from './issues';
import { RegionList } from './RegionList';

export interface WorkspaceProps {
  definition: ProjectDefinition;
  item: TaskDetail['item'];
  media: TaskDetail['media'];
  value: Annotation;
  /** Absent for a read-only view. `control` names the control that changed. */
  onChange?: (next: Annotation, control: string) => void;
  issues?: Issue[];
  /** Shown under the controls: the submit button, or the review form. */
  actions?: ReactNode;
}

const regionsOf = (value: Annotation, control: RegionControlDef): Region[] =>
  Array.isArray(value[control.name]) ? (value[control.name] as Region[]) : [];

/**
 * The annotation screen, built from the project definition: objects on the
 * left (with the regions of their region control), controls on the right.
 */
export function Workspace({ definition, item, media, value, onChange, issues = [], actions }: WorkspaceProps) {
  const [selected, setSelected] = useState<{ control: string; id: string } | null>(null);
  const [activeLabels, setActiveLabels] = useState<Record<string, string>>({});
  const controlNames = new Set(definition.controls.map((c) => c.name));
  const general = issues.filter((issue) => typeof issue.path[0] !== 'string' || !controlNames.has(issue.path[0]));

  // After a failed check, open the first region that has a problem.
  useEffect(() => {
    for (const issue of issues) {
      const [name, index] = issue.path;
      if (typeof name !== 'string' || typeof index !== 'number') continue;
      const list = value[name];
      if (Array.isArray(list) && list[index]) {
        setSelected({ control: name, id: (list[index] as Region).id });
        return;
      }
    }
    // Only when new issues arrive, not on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issues]);

  // Keys 1-9 pick the label for new regions of the first region control.
  const firstRegionControl = definition.controls.find(isRegionControl);
  useEffect(() => {
    if (!onChange || !firstRegionControl) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const label = firstRegionControl.labels[Number(event.key) - 1];
      if (/^[1-9]$/.test(event.key) && label) setActiveLabels((prev) => ({ ...prev, [firstRegionControl.name]: label }));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onChange, firstRegionControl]);

  const set = (name: string, next: unknown) => {
    if (!onChange) return;
    const copy = { ...value };
    if (next === undefined) delete copy[name];
    else copy[name] = next;
    onChange(copy, name);
  };

  const editing = (control: RegionControlDef): RegionEditing => {
    const regions = regionsOf(value, control);
    const invalidIds = new Set(
      issues.flatMap((issue) =>
        issue.path[0] === control.name && typeof issue.path[1] === 'number' && regions[issue.path[1]] ? [regions[issue.path[1]].id] : [],
      ),
    );
    return {
      control,
      regions,
      selectedId: selected?.control === control.name ? selected.id : null,
      onSelect: (id) => setSelected(id ? { control: control.name, id } : null),
      onChange: onChange ? (next) => set(control.name, next.length ? next : undefined) : undefined,
      activeLabel: activeLabels[control.name] ?? control.labels[0],
      invalidIds,
    };
  };

  return (
    <Grid gap="lg">
      <Grid.Col span={{ base: 12, md: 7 }}>
        <Stack gap="md">
          {definition.objects.map((object) => {
            const regionControl = regionControlFor(definition, object.name);
            const regionEditing = regionControl ? editing(regionControl) : undefined;
            return (
              <Card key={object.name} withBorder padding="md" data-testid={`object-${object.name}`}>
                <Group justify="space-between" mb="xs" gap="xs">
                  <Text size="xs" tt="uppercase" fw={700} c="dimmed">
                    {object.title ?? object.name}
                  </Text>
                  {regionControl && onChange && (
                    <Group gap={6} data-testid={`labels-${regionControl.name}`}>
                      {regionControl.labels.map((label, i) => {
                        const active = regionEditing!.activeLabel === label;
                        return (
                          <Button
                            key={label}
                            size="compact-xs"
                            color={labelColor(regionControl, label)}
                            variant={active ? 'filled' : 'light'}
                            onClick={() => setActiveLabels((prev) => ({ ...prev, [regionControl.name]: label }))}
                            // Keep focus where it was, so keys like Space still reach the object.
                            onMouseDown={(event) => event.preventDefault()}
                            aria-pressed={active}
                            title={i < 9 && regionControl === firstRegionControl ? `Press ${i + 1}` : undefined}
                          >
                            {label}
                          </Button>
                        );
                      })}
                    </Group>
                  )}
                </Group>
                <ObjectView object={object} data={item.data} media={media[object.name]} regions={regionEditing} />
              </Card>
            );
          })}
        </Stack>
      </Grid.Col>
      <Grid.Col span={{ base: 12, md: 5 }}>
        <Card withBorder padding="md" className="workspace-controls" data-testid="workspace-controls">
          <Stack gap="md">
            {general.length > 0 && (
              <Alert color="red" title="Problems with this answer" data-testid="general-issues">
                <List size="sm">
                  {general.map((issue, i) => (
                    <List.Item key={i}>
                      {issue.path.length ? `${formatPath(issue.path)}: ` : ''}
                      {issue.message}
                    </List.Item>
                  ))}
                </List>
              </Alert>
            )}
            {definition.controls.map((control) => {
              if (isPerRegion(control)) return null;
              if (isRegionControl(control)) {
                const e = editing(control);
                return (
                  <RegionList
                    key={control.name}
                    control={control}
                    perRegion={perRegionControlsOf(definition, control)}
                    regions={e.regions}
                    selectedId={e.selectedId}
                    onSelect={e.onSelect}
                    onChange={e.onChange}
                    issues={issuesUnder(issues, [control.name])}
                  />
                );
              }
              return (
                <ValueControl
                  key={control.name}
                  control={control as ValueControlDef}
                  value={value[control.name]}
                  onChange={onChange ? (next) => set(control.name, next) : undefined}
                  error={errorAt(issues, [control.name])}
                />
              );
            })}
            {actions}
          </Stack>
        </Card>
      </Grid.Col>
    </Grid>
  );
}
