import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import {
  buildAnnotationSchema,
  checkAnnotation,
  perRegionControlsOf,
  regionControlFor,
  type Annotation,
  type Region,
} from '../../../shared/annotation/schema';
import type { Issue, TaskDetail } from '../../../shared/api';
import { isPerRegion, isRegionControl, type ControlDef, type RegionControlDef, type ValueControlDef } from '../../../shared/controls';
import type { ProjectDefinition } from '../../../shared/definition/schema';
import { ValueControl } from '../controls';
import { ObjectView, type RegionEditing } from '../objects/ObjectView';
import { labelColor, regionNouns } from '../regions';
import { errorAt, formatPath, issuesUnder } from './issues';
import { RegionList } from './RegionList';
import { OptionalTag, Step, Steps, type StepState } from './Steps';

export interface WorkspaceProps {
  definition: ProjectDefinition;
  item: TaskDetail['item'];
  media: TaskDetail['media'];
  value: Annotation;
  /** Absent for a read-only view. `control` names the control that changed. */
  onChange?: (next: Annotation, control: string) => void;
  issues?: Issue[];
  /**
   * With `aside`, the answer is read back under the item and `aside` fills the
   * panel (review, admin). Without it, the panel is the form: the controls as
   * numbered steps, `notice` above them and `footer` pinned below.
   */
  aside?: ReactNode;
  notice?: ReactNode;
  footer?: ReactNode;
  /** Title row of the answer read back under the item. */
  answerHead?: ReactNode;
  /** False when there is no answer to read back yet. */
  showAnswer?: boolean;
}

const regionsOf = (value: Annotation, control: RegionControlDef): Region[] =>
  Array.isArray(value[control.name]) ? (value[control.name] as Region[]) : [];

/** The control's title, without an "(optional)" that the step already shows. */
const titleOf = (control: ControlDef) => {
  const title = control.title ?? control.name;
  return control.required ? title : title.replace(/\s*\(optional\)\s*$/i, '');
};

/**
 * The annotation screen, built from the project definition: the item's objects
 * on the left (with the regions of their region control), the panel on the right.
 */
export function Workspace({
  definition,
  item,
  media,
  value,
  onChange,
  issues = [],
  aside,
  notice,
  footer,
  answerHead,
  showAnswer = true,
}: WorkspaceProps) {
  const [selected, setSelected] = useState<{ control: string; id: string } | null>(null);
  const [activeLabels, setActiveLabels] = useState<Record<string, string>>({});
  const fields = definition.controls.filter((c) => !isPerRegion(c));
  const controlNames = new Set(definition.controls.map((c) => c.name));
  const general = issues.filter((issue) => typeof issue.path[0] !== 'string' || !controlNames.has(issue.path[0]));

  // What is answered so far, checked as the server will check it; shown as ticks, never as errors.
  const schema = useMemo(() => buildAnnotationSchema(definition), [definition]);
  const pending = useMemo(() => {
    const checked = checkAnnotation(schema, value);
    return new Set(checked.ok ? [] : checked.issues.map((issue) => issue.path[0]));
  }, [schema, value]);

  // After a failed check, open the first region that has a problem and bring the first marked step into view.
  useEffect(() => {
    if (!issues.length) return;
    document.querySelector('.step[data-state=error]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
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

  /** The input for one control, without its title: the step or answer row around it shows that. */
  const field = (control: ControlDef) => {
    if (isRegionControl(control)) {
      const e = editing(control);
      return (
        <RegionList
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
        control={control as ValueControlDef}
        value={value[control.name]}
        onChange={onChange ? (next) => set(control.name, next) : undefined}
        error={errorAt(issues, [control.name])}
        bare
      />
    );
  };

  const count = (control: ControlDef) => {
    if (!isRegionControl(control)) return null;
    const n = regionsOf(value, control).length;
    if (!n) return null;
    const { noun, plural } = regionNouns(control);
    return (
      <span className="step-count tnum" data-testid={`count-${control.name}`}>
        {n} {n === 1 ? noun : plural}
      </span>
    );
  };

  const objects = definition.objects.map((object) => {
    const regionControl = regionControlFor(definition, object.name);
    const regionEditing = regionControl ? editing(regionControl) : undefined;
    return (
      <section key={object.name} className="object-card" data-testid={`object-${object.name}`}>
        <div className="object-card-head">
          <span className="object-title">{object.title ?? object.name}</span>
          {regionControl && onChange && (
            <LabelPicker
              control={regionControl}
              active={regionEditing!.activeLabel}
              onPick={(label) => setActiveLabels((prev) => ({ ...prev, [regionControl.name]: label }))}
              withKeys={regionControl === firstRegionControl}
            />
          )}
        </div>
        <div className="object-card-body">
          <ObjectView object={object} data={item.data} media={media[object.name]} regions={regionEditing} />
        </div>
      </section>
    );
  });

  if (aside !== undefined) {
    return (
      <div className="workspace">
        <div className="workspace-main">
          {objects}
          {showAnswer && (
            <section className="object-card answer-card" data-testid="answer">
              {answerHead}
              <div className="answer-fields">
                {fields.map((control) => (
                  <div key={control.name} className="answer-field">
                    <div className="answer-field-head">
                      <span className="answer-title">{titleOf(control)}</span>
                      {count(control)}
                    </div>
                    {field(control)}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
        <aside className="workspace-panel">{aside}</aside>
      </div>
    );
  }

  const states: StepState[] = fields.map((control) => {
    if (issues.some((issue) => issue.path[0] === control.name)) return 'error';
    const answered = isRegionControl(control) ? regionsOf(value, control).length > 0 : value[control.name] !== undefined;
    if (answered && !pending.has(control.name)) return 'done';
    return control.required || answered ? 'todo' : 'optional';
  });
  const next = onChange ? states.indexOf('todo') : -1;
  if (next >= 0) states[next] = 'current';

  return (
    <div className="workspace">
      <div className="workspace-main">{objects}</div>
      <aside className="workspace-panel" data-testid="workspace-controls">
        {notice}
        {general.length > 0 && (
          <div className="notice" data-tone="error" data-testid="general-issues">
            <div className="notice-head">Problems with this answer</div>
            <ul className="notice-list">
              {general.map((issue, i) => (
                <li key={i}>
                  {issue.path.length ? `${formatPath(issue.path)}: ` : ''}
                  {issue.message}
                </li>
              ))}
            </ul>
          </div>
        )}
        <Steps>
          {fields.map((control, i) => (
            <Step
              key={control.name}
              n={i + 1}
              state={states[i]}
              title={titleOf(control)}
              meta={count(control) ?? (control.required ? null : <OptionalTag />)}
              hint={control.hint}
              testId={`step-${control.name}`}
            >
              {field(control)}
            </Step>
          ))}
        </Steps>
        {footer && <div className="panel-footer">{footer}</div>}
      </aside>
    </div>
  );
}

/** The labels a new region can get, in the label colors; keys 1-9 pick them too. */
function LabelPicker({
  control,
  active,
  onPick,
  withKeys,
}: {
  control: RegionControlDef;
  active: string;
  onPick: (label: string) => void;
  withKeys: boolean;
}) {
  return (
    <div className="label-picker" role="group" aria-label={`Label for new ${regionNouns(control).plural}`} data-testid={`labels-${control.name}`}>
      {control.labels.map((label, i) => (
        <button
          key={label}
          type="button"
          className="label-chip"
          style={{ '--chip-color': labelColor(control, label) } as CSSProperties}
          aria-pressed={active === label}
          aria-label={label}
          onClick={() => onPick(label)}
          // Keep focus where it was, so keys like Space still reach the object.
          onMouseDown={(event) => event.preventDefault()}
        >
          <span className="label-dot" />
          {label}
          {withKeys && i < 9 && <span className="key">{i + 1}</span>}
        </button>
      ))}
    </div>
  );
}
