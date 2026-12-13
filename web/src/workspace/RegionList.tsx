import { Badge, Box, Card, CloseButton, ColorSwatch, Group, Select, Stack, Text } from '@mantine/core';
import type { Region } from '../../../shared/annotation/schema';
import type { Issue } from '../../../shared/api';
import type { PerRegionControlDef, RegionControlDef } from '../../../shared/controls';
import { ValueControl } from '../controls';
import { labelColor, regionKindViews, regionNouns } from '../regions';
import { errorAt, issuesUnder } from './issues';

interface RegionListProps {
  control: RegionControlDef;
  perRegion: PerRegionControlDef[];
  regions: Region[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onChange?: (regions: Region[]) => void;
  issues: Issue[];
}

/** The regions of one region control: label, position, per-region answers and problems. */
export function RegionList({ control, perRegion, regions, selectedId, onSelect, onChange, issues }: RegionListProps) {
  const view = regionKindViews[control.type];
  const { noun, plural } = regionNouns(control);
  const listError = errorAt(issues, [control.name]);

  const update = (index: number, patch: Record<string, unknown>) => {
    if (!onChange) return;
    onChange(
      regions.map((region, i) => {
        if (i !== index) return region;
        const next: Region = { ...region, ...patch };
        for (const [key, value] of Object.entries(patch)) if (value === undefined) delete next[key];
        return next;
      }),
    );
  };
  const remove = (index: number) => {
    if (!onChange) return;
    if (regions[index].id === selectedId) onSelect(null);
    onChange(regions.filter((_, i) => i !== index));
  };

  return (
    <Stack gap="xs" data-testid={`regions-${control.name}`}>
      <Group justify="space-between" gap="xs">
        <Text size="sm" fw={500}>
          {control.title ?? control.name}
          {control.required && (
            <Text component="span" c="red">
              {' '}
              *
            </Text>
          )}
        </Text>
        <Badge variant="light" color="gray">
          {regions.length} {regions.length === 1 ? noun : plural}
        </Badge>
      </Group>
      {control.hint && (
        <Text size="xs" c="dimmed">
          {control.hint}
        </Text>
      )}
      {onChange && (
        <Text size="xs" c="dimmed">
          {view.hint}
        </Text>
      )}
      {listError && (
        <Text size="xs" c="red" data-testid={`error-${control.name}`}>
          {listError}
        </Text>
      )}
      {regions.map((region, index) => {
        const selected = region.id === selectedId;
        const own = issuesUnder(issues, [control.name, index]);
        // Problems with a per-region answer show under that answer when the region is open.
        const shownInFields = (issue: Issue) => selected && perRegion.some((pc) => issue.path[2] === pc.name && issue.path.length === 3);
        const color = labelColor(control, region.label);
        const answered = perRegion.filter((pc) => region[pc.name] !== undefined);
        return (
          <Card
            key={region.id}
            withBorder
            padding="xs"
            onClick={() => onSelect(region.id)}
            style={{
              cursor: 'pointer',
              borderColor: own.length ? 'var(--mantine-color-red-6)' : selected ? color : undefined,
              boxShadow: selected ? `0 0 0 1px ${color}` : undefined,
            }}
            data-testid={`region-${control.name}-${index}`}
            data-selected={selected || undefined}
          >
            <Group gap="xs" wrap="nowrap">
              <ColorSwatch color={color} size={12} />
              <Text size="sm" fw={600} style={{ whiteSpace: 'nowrap' }}>
                {noun[0].toUpperCase() + noun.slice(1)} {index + 1}
              </Text>
              {onChange ? (
                <Select
                  size="xs"
                  w={130}
                  data={control.labels}
                  value={region.label}
                  allowDeselect={false}
                  onChange={(label) => label && update(index, { label })}
                  aria-label={`Label of ${noun} ${index + 1}`}
                />
              ) : (
                <Badge color={color} variant="light">
                  {region.label}
                </Badge>
              )}
              <Text size="xs" c="dimmed" style={{ flex: 1 }} truncate>
                {view.describe(region)}
              </Text>
              {onChange && (
                <CloseButton
                  size="sm"
                  aria-label={`Delete ${noun} ${index + 1}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    remove(index);
                  }}
                />
              )}
            </Group>
            {!selected && answered.length > 0 && (
              // The per-region answers in short, so they can be read without opening each region.
              <Text size="xs" c="dimmed" mt={4} lineClamp={onChange ? 1 : undefined} data-testid={`region-${control.name}-${index}-answers`}>
                {answered.map((pc) => String(region[pc.name])).join(' · ')}
              </Text>
            )}
            {selected &&
              perRegion.map((pc) => (
                <Box key={pc.name} mt="xs" onClick={(event) => event.stopPropagation()}>
                  <ValueControl
                    control={pc}
                    value={region[pc.name]}
                    onChange={onChange ? (value) => update(index, { [pc.name]: value }) : undefined}
                    error={errorAt(issues, [control.name, index, pc.name])}
                  />
                </Box>
              ))}
            {own
              .filter((issue) => !shownInFields(issue))
              .map((issue, i) => (
                <Text key={i} size="xs" c="red" mt={4}>
                  {issue.path.length > 2 && !String(issue.message).includes(String(issue.path[2])) ? `${issue.path[2]}: ` : ''}
                  {issue.message}
                </Text>
              ))}
          </Card>
        );
      })}
    </Stack>
  );
}
