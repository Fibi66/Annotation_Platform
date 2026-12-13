import { Alert, Text } from '@mantine/core';
import type { Region } from '../../../shared/annotation/schema';
import type { MediaRef } from '../../../shared/api';
import type { RegionControlDef } from '../../../shared/controls';
import type { ObjectDef } from '../../../shared/definition/schema';
import { AudioObject } from './AudioObject';
import { ImageObject } from './ImageObject';
import { TextObject } from './TextObject';

/** What an image or audio object needs to show and edit the regions of its region control. */
export interface RegionEditing {
  control: RegionControlDef;
  regions: Region[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Absent when read-only. */
  onChange?: (regions: Region[]) => void;
  /** Label given to a newly drawn region. */
  activeLabel: string;
  invalidIds: ReadonlySet<string>;
}

export interface MediaObjectProps {
  object: ObjectDef;
  media: MediaRef;
  regions?: RegionEditing;
}

/** Show one object of an item. Image and audio objects also draw the regions of their region control. */
export function ObjectView({
  object,
  data,
  media,
  regions,
}: {
  object: ObjectDef;
  data: Record<string, unknown>;
  media?: MediaRef;
  regions?: RegionEditing;
}) {
  const value = data[object.value.slice(1)];
  if (object.type === 'text') return <TextObject object={object} text={typeof value === 'string' ? value : String(value ?? '')} />;
  if (!media) return <Text c="dimmed">No file for this item.</Text>;
  if (media.missing) {
    return (
      <Alert color="red" title="File not found" data-testid="media-missing">
        {String(value)} is no longer in the project folder. Ask the admin to restore it.
      </Alert>
    );
  }
  if (object.type === 'image') return <ImageObject object={object} media={media} regions={regions} />;
  return <AudioObject object={object} media={media} regions={regions} />;
}
