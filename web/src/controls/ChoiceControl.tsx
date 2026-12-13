import { Group, Radio } from '@mantine/core';
import type { ChoiceDef } from '../../../shared/controls';
import { Answer } from './Answer';
import type { ValueControlProps } from './types';

/** Pick one option. Options may be numbers; the radio values are strings, so map them back. */
export function ChoiceControl({ control, value, onChange, error, label, bare }: ValueControlProps<ChoiceDef>) {
  const title = label ?? control.title ?? control.name;
  const picked = value === undefined || value === null ? null : String(value);
  if (!onChange) {
    return (
      <Answer title={bare ? undefined : title} empty={picked === null} testId={`control-${control.name}`}>
        <span className="answer-chip">{picked}</span>
      </Answer>
    );
  }
  return (
    <Radio.Group
      label={bare ? undefined : title}
      aria-label={bare ? title : undefined}
      description={bare ? undefined : control.hint}
      value={picked}
      onChange={(next) => onChange(control.options.find((option) => String(option) === next))}
      error={error}
      data-testid={`control-${control.name}`}
    >
      <Group mt={bare ? 2 : 6} gap="md">
        {control.options.map((option) => (
          <Radio key={String(option)} value={String(option)} label={String(option)} />
        ))}
      </Group>
    </Radio.Group>
  );
}
