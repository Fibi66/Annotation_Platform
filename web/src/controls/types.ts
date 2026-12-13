import type { ValueControlDef } from '../../../shared/controls';

export interface ValueControlProps<D extends ValueControlDef = ValueControlDef> {
  control: D;
  value: unknown;
  /** Absent when the control is read-only (review and admin pages). Undefined removes the value. */
  onChange?: (value: unknown) => void;
  error?: string;
  /** Overrides the control's title, e.g. inside a region. */
  label?: string;
  /** No title or hint of its own: a numbered step around it shows them. */
  bare?: boolean;
}
