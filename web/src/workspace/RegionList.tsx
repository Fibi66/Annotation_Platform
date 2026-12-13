import { CloseButton, Select } from '@mantine/core';
import { IconPointer } from '@tabler/icons-react';
import type { CSSProperties } from 'react';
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

/**
 * The regions of one region control: label, position, per-region answers and
 * problems. The step or answer around it shows the control's title and count.
 */
export function RegionList({ control, perRegion, regions, selectedId, onSelect, onChange, issues }: RegionListProps) {
  const view = regionKindViews[control.type];
  const { noun, plural } = regionNouns(control);
  const Noun = noun[0].toUpperCase() + noun.slice(1);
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
    <div className="region-list" data-testid={`regions-${control.name}`}>
      {regions.length === 0 &&
        (onChange ? (
          <div className="region-empty" data-invalid={listError ? true : undefined}>
            <IconPointer size={16} stroke={1.75} />
            {view.hint}
          </div>
        ) : (
          <span className="answer-empty">No {plural}</span>
        ))}
      {/* With nothing drawn yet, the hint above turning red says it all. */}
      {listError && regions.length > 0 && (
        <div className="field-error" data-testid={`error-${control.name}`}>
          {listError}
        </div>
      )}
      {regions.map((region, index) => {
        const selected = region.id === selectedId;
        const own = issuesUnder(issues, [control.name, index]);
        // Problems with a per-region answer show under that answer when the region is open.
        const shownInFields = (issue: Issue) => selected && perRegion.some((pc) => issue.path[2] === pc.name && issue.path.length === 3);
        const answered = perRegion.filter((pc) => region[pc.name] !== undefined);
        const where = view.describe(region);
        return (
          <div
            key={region.id}
            className="region-card"
            onClick={() => onSelect(region.id)}
            style={{ '--region-color': labelColor(control, region.label) } as CSSProperties}
            data-testid={`region-${control.name}-${index}`}
            data-selected={selected || undefined}
            data-invalid={own.length ? true : undefined}
          >
            <div className="region-row">
              {/* The same number and color as the region's tag on the image or waveform. */}
              <span className="region-num tnum">
                <span className="sr-only">{Noun} </span>
                {index + 1}
              </span>
              {onChange ? (
                <Select
                  size="xs"
                  w={120}
                  data={control.labels}
                  value={region.label}
                  allowDeselect={false}
                  onChange={(label) => label && update(index, { label })}
                  aria-label={`Label of ${noun} ${index + 1}`}
                />
              ) : (
                <span className="region-label">{region.label}</span>
              )}
              <span className="region-where tnum">{where}</span>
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
            </div>
            {!selected && answered.length > 0 && (
              // The per-region answers in short, so they can be read without opening each region.
              <div className={onChange ? 'region-answers clamp' : 'region-answers'} data-testid={`region-${control.name}-${index}-answers`}>
                {answered.map((pc) => String(region[pc.name])).join(' · ')}
              </div>
            )}
            {selected &&
              perRegion.map((pc) => (
                <div key={pc.name} className="region-field" onClick={(event) => event.stopPropagation()}>
                  <ValueControl
                    control={pc}
                    value={region[pc.name]}
                    onChange={onChange ? (value) => update(index, { [pc.name]: value }) : undefined}
                    error={errorAt(issues, [control.name, index, pc.name])}
                  />
                </div>
              ))}
            {own
              .filter((issue) => !shownInFields(issue))
              .map((issue, i) => (
                <div key={i} className="field-error">
                  {issue.path.length > 2 && !String(issue.message).includes(String(issue.path[2])) ? `${issue.path[2]}: ` : ''}
                  {issue.message}
                </div>
              ))}
          </div>
        );
      })}
    </div>
  );
}
