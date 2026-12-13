import type { Region } from '../../shared/annotation/schema';
import { controlKinds, type RegionControlDef } from '../../shared/controls';

/** Label colors, in the order labels are listed in the control. */
const PALETTE = ['#4c6ef5', '#f76707', '#0ca678', '#ae3ec9', '#74b816', '#d6336c', '#1098ad', '#f59f00'];

export function labelColor(control: RegionControlDef, label: string): string {
  const index = control.labels.indexOf(label);
  return PALETTE[(index < 0 ? 0 : index) % PALETTE.length];
}

/** "1:05.3" */
export function formatSeconds(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

const num = (value: unknown) => (typeof value === 'number' ? value : NaN);

/**
 * The page side of each region kind: how to add the first one (shown while
 * there is none) and what to say about one in the list. A box needs no words:
 * its number is on the image.
 */
export const regionKindViews: Record<RegionControlDef['type'], { hint: string; describe: (region: Region) => string }> = {
  bbox: {
    hint: 'Drag on the image to draw a box',
    describe: () => '',
  },
  segments: {
    hint: 'Drag across the waveform, or use Mark start and Mark end',
    describe: (r) => `${formatSeconds(num(r.start))} – ${formatSeconds(num(r.end))}`,
  },
};

/** A new id that no region in the list uses. */
export function newRegionId(regions: Region[]): string {
  let n = regions.length + 1;
  const used = new Set(regions.map((r) => r.id));
  while (used.has(`r${n}`)) n++;
  return `r${n}`;
}

/** "box" / "boxes", from the control library. */
export function regionNouns(control: RegionControlDef): { noun: string; plural: string } {
  const region = controlKinds[control.type].region!;
  return { noun: region.noun, plural: region.plural };
}
