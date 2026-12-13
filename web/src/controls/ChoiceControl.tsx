import { Group, Radio } from '@mantine/core';
import type { ChoiceDef } from '../../../shared/controls';
import type { ValueControlProps } from './types';

/** Pick one option. Options may be numbers; the radio values are strings, so map them back. */
export function ChoiceControl({ control, value, onChange, error, label }: ValueControlProps<ChoiceDef>) {
  return (
    <Radio.Group
      label={label ?? control.title ?? control.name}
      description={control.hint}
      withAsterisk={control.required}
      value={value === undefined || value === null ? null : String(value)}
      onChange={(next) => onChange?.(control.options.find((option) => String(option) === next))}
      error={error}
      readOnly={!onChange}
      data-testid={`control-${control.name}`}
    >
      <Group mt={6} gap="md">
        {control.options.map((option) => (
          <Radio key={String(option)} value={String(option)} label={String(option)} />
        ))}
      </Group>
    </Radio.Group>
  );
}
