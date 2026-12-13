import { Textarea } from '@mantine/core';
import type { TextDef } from '../../../shared/controls';
import type { ValueControlProps } from './types';

/** Free text. An emptied box removes the value, so "required" reads as missing rather than blank. */
export function TextControl({ control, value, onChange, error, label }: ValueControlProps<TextDef>) {
  return (
    <Textarea
      label={label ?? control.title ?? control.name}
      description={control.hint}
      withAsterisk={control.required}
      placeholder={onChange ? control.placeholder : undefined}
      autosize
      minRows={3}
      maxRows={12}
      value={typeof value === 'string' ? value : ''}
      onChange={(event) => onChange?.(event.currentTarget.value === '' ? undefined : event.currentTarget.value)}
      readOnly={!onChange}
      error={error}
      data-testid={`control-${control.name}`}
    />
  );
}
