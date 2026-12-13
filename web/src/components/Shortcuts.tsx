import { ActionIcon, Kbd, Popover, Tooltip } from '@mantine/core';
import { IconKeyboard } from '@tabler/icons-react';
import { Fragment } from 'react';
import { isRegionControl } from '../../../shared/controls';
import type { ProjectDefinition } from '../../../shared/definition/schema';
import { MOD_KEY } from '../util';

/** The keys that work while annotating a task of this project. */
export function shortcutsFor(definition: ProjectDefinition): { keys: string[]; action: string }[] {
  const types = new Set(definition.objects.map((o) => o.type));
  const regions = definition.controls.some(isRegionControl);
  const list: { keys: string[]; action: string }[] = [];
  if (regions) list.push({ keys: ['1', '9'], action: 'Pick a label' });
  if (types.has('audio')) {
    list.push({ keys: ['Space'], action: 'Play or pause' });
    if (regions) list.push({ keys: ['['], action: 'Mark start' }, { keys: [']'], action: 'Mark end' });
  }
  if (types.has('image') && regions) list.push({ keys: ['←', '↑', '→', '↓'], action: 'Move the selected box' });
  if (regions) list.push({ keys: ['Delete'], action: 'Remove the selected one' }, { keys: ['Esc'], action: 'Deselect' });
  list.push({ keys: [MOD_KEY, 'Enter'], action: 'Submit' });
  return list;
}

/** A keyboard button that lists the shortcuts. */
export function Shortcuts({ definition }: { definition: ProjectDefinition }) {
  return (
    <Popover position="bottom-end" width={280} shadow="md">
      <Popover.Target>
        <Tooltip label="Keyboard shortcuts">
          <ActionIcon variant="default" size={36} aria-label="Keyboard shortcuts" data-testid="shortcuts-button">
            <IconKeyboard size={18} stroke={1.75} />
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown p="xs">
        <div className="shortcut-list" data-testid="shortcuts">
          {shortcutsFor(definition).map(({ keys, action }) => (
            <div className="shortcut-row" key={action}>
              <span>{action}</span>
              <span className="shortcut-keys">
                {keys.map((key, i) => (
                  <Fragment key={key}>
                    {i > 0 && keys[0] === '1' && <span className="shortcut-sep">–</span>}
                    <Kbd size="xs">{key}</Kbd>
                  </Fragment>
                ))}
              </span>
            </div>
          ))}
        </div>
      </Popover.Dropdown>
    </Popover>
  );
}
