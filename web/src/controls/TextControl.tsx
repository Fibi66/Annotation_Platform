import { Textarea } from '@mantine/core';
import type { TextDef } from '../../../shared/controls';
import { Answer } from './Answer';
import type { ValueControlProps } from './types';

/** Free text. An emptied box removes the value, so "required" reads as missing rather than blank. */
export function TextControl({ control, value, onChange, error, label, bare }: ValueControlProps<TextDef>) {
  const title = label ?? control.title ?? control.name;
  const text = typeof value === 'string' ? value : '';
  if (!onChange) {
    return (
      <Answer title={bare ? undefined : title} empty={!text} testId={`control-${control.name}`}>
        <div className="answer-text">{text}</div>
      </Answer>
    );
  }
  return (
    <Textarea
      label={bare ? undefined : title}
      aria-label={bare ? title : undefined}
      description={bare ? undefined : control.hint}
      placeholder={control.placeholder}
      autosize
      minRows={3}
      maxRows={12}
      value={text}
      onChange={(event) => onChange(event.currentTarget.value === '' ? undefined : event.currentTarget.value)}
      error={error}
      data-testid={`control-${control.name}`}
    />
  );
}
