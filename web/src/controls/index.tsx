import type { ComponentType } from 'react';
import type { ValueControlDef } from '../../../shared/controls';
import { ChoiceControl } from './ChoiceControl';
import { TextControl } from './TextControl';
import type { ValueControlProps } from './types';

/** The page side of the control library: one component per value control kind. */
const valueControlViews: { [K in ValueControlDef['type']]: ComponentType<ValueControlProps<Extract<ValueControlDef, { type: K }>>> } = {
  choice: ChoiceControl,
  text: TextControl,
};

export function ValueControl(props: ValueControlProps) {
  const View = valueControlViews[props.control.type] as ComponentType<ValueControlProps>;
  return <View {...props} />;
}
