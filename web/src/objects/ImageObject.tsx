import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Region } from '../../../shared/annotation/schema';
import { labelColor, newRegionId } from '../regions';
import type { MediaObjectProps } from './ObjectView';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
type Corner = 'nw' | 'ne' | 'sw' | 'se';
type Drag =
  /** `clicked`: the box under the pointer; a click without dragging selects it. */
  | { kind: 'draw'; x: number; y: number; clicked?: string }
  | { kind: 'move'; id: string; x: number; y: number; original: Box }
  | { kind: 'resize'; id: string; corner: Corner; original: Box };

/** Boxes smaller than this (percent of a side) count as a click, not a box. */
const MIN_SIDE = 0.8;
const CORNERS: Corner[] = ['nw', 'ne', 'sw', 'se'];
const round = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** A box from two corners, kept inside the image, in percent with two decimals. */
function fromCorners(x1: number, y1: number, x2: number, y2: number): Box {
  const x = round(clamp(Math.min(x1, x2), 0, 100));
  const y = round(clamp(Math.min(y1, y2), 0, 100));
  const right = round(clamp(Math.max(x1, x2), 0, 100));
  const bottom = round(clamp(Math.max(y1, y2), 0, 100));
  return { x, y, width: round(right - x), height: round(bottom - y) };
}

const boxOf = (r: Region): Box => ({ x: Number(r.x), y: Number(r.y), width: Number(r.width), height: Number(r.height) });
const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

/**
 * An image with the boxes of its bbox control on top. Coordinates are percent
 * of the image, so boxes stay put at any display size. Dragging always draws a
 * new box, even inside another one (objects often overlap); a click selects a
 * box. The selected box moves by its label tag or the arrow keys (Shift for
 * bigger steps) and resizes by its corners. Delete removes it; Escape
 * clears the selection.
 */
export function ImageObject({ object, media, regions: editing }: MediaObjectProps) {
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [preview, setPreviewState] = useState<{ id: string | null; box: Box } | null>(null);
  // The pointer can be released before React renders the last move; read the latest box from here.
  const latest = useRef<{ id: string | null; box: Box } | null>(null);
  const setPreview = (next: { id: string | null; box: Box } | null) => {
    latest.current = next;
    setPreviewState(next);
  };
  const editable = !!editing?.onChange;

  useEffect(() => {
    if (!editing?.selectedId) return;
    const onKey = (event: KeyboardEvent) => {
      if (typing(event.target)) return;
      if (event.key === 'Escape') editing.onSelect(null);
      if (!editing.onChange) return;
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        editing.onChange(editing.regions.filter((r) => r.id !== editing.selectedId));
        editing.onSelect(null);
      }
      const step = event.shiftKey ? 2 : 0.5;
      const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
      if (delta) {
        event.preventDefault();
        editing.onChange(
          editing.regions.map((r) => {
            if (r.id !== editing.selectedId) return r;
            const b = boxOf(r);
            return { ...r, x: round(clamp(b.x + delta[0], 0, 100 - b.width)), y: round(clamp(b.y + delta[1], 0, 100 - b.height)) };
          }),
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing]);

  const point = (event: PointerEvent) => {
    const rect = stage.current!.getBoundingClientRect();
    return {
      x: clamp(((event.clientX - rect.left) / rect.width) * 100, 0, 100),
      y: clamp(((event.clientY - rect.top) / rect.height) * 100, 0, 100),
    };
  };
  const begin = (event: PointerEvent, next: Drag) => {
    if (event.button !== 0) return;
    stage.current!.setPointerCapture(event.pointerId);
    drag.current = next;
  };

  const startDraw = (event: PointerEvent, clicked?: string) => {
    const p = point(event);
    begin(event, { kind: 'draw', ...p, clicked });
    setPreview({ id: null, box: { ...p, width: 0, height: 0 } });
  };

  const onStageDown = (event: PointerEvent) => {
    if (!editing) return;
    if (editable) startDraw(event);
    else editing.onSelect(null);
  };

  const onMove = (event: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = point(event);
    if (d.kind === 'draw') setPreview({ id: null, box: fromCorners(d.x, d.y, p.x, p.y) });
    if (d.kind === 'move') {
      const { original: o } = d;
      const x = round(clamp(o.x + p.x - d.x, 0, 100 - o.width));
      const y = round(clamp(o.y + p.y - d.y, 0, 100 - o.height));
      setPreview({ id: d.id, box: { ...o, x, y } });
    }
    if (d.kind === 'resize') {
      const o = d.original;
      const anchorX = d.corner.includes('w') ? o.x + o.width : o.x;
      const anchorY = d.corner.includes('n') ? o.y + o.height : o.y;
      setPreview({ id: d.id, box: fromCorners(anchorX, anchorY, p.x, p.y) });
    }
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    const done = latest.current;
    setPreview(null);
    if (!d || !editing?.onChange || !done) return;
    const bigEnough = done.box.width >= MIN_SIDE && done.box.height >= MIN_SIDE;
    if (d.kind === 'draw') {
      if (!bigEnough) {
        editing.onSelect(d.clicked ?? null);
        return;
      }
      const id = newRegionId(editing.regions);
      editing.onChange([...editing.regions, { id, label: editing.activeLabel, ...done.box }]);
      editing.onSelect(id);
    } else if (bigEnough) {
      editing.onChange(editing.regions.map((r) => (r.id === d.id ? { ...r, ...done.box } : r)));
    }
  };

  const draft = preview && preview.id === null ? preview.box : null;
  return (
    <div className="image-stage-wrap">
      <div
        ref={stage}
        className={`image-stage${editable ? ' editable' : ''}`}
        onPointerDown={onStageDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        data-testid={`image-${object.name}`}
      >
        <img src={media.url} alt={object.title ?? object.name} draggable={false} />
        {editing?.regions.map((region, index) => {
          const box = preview?.id === region.id ? preview.box : boxOf(region);
          const color = labelColor(editing.control, region.label);
          const selected = region.id === editing.selectedId;
          return (
            <div
              key={region.id}
              className={`bbox${editable ? ' editable' : ''}`}
              data-selected={selected || undefined}
              data-invalid={editing.invalidIds.has(region.id) || undefined}
              data-testid={`box-${index}`}
              style={{
                left: `${box.x}%`,
                top: `${box.y}%`,
                width: `${box.width}%`,
                height: `${box.height}%`,
                borderColor: color,
                background: selected ? `${color}33` : undefined,
              }}
              onPointerDown={(event) => {
                event.stopPropagation();
                if (editable) startDraw(event, region.id);
                else editing.onSelect(region.id);
              }}
            >
              <span
                className={`bbox-tag${box.y < 5 ? ' inside' : ''}${selected && editable ? ' grip' : ''}`}
                style={{ background: color }}
                title={selected && editable ? 'Drag to move' : undefined}
                data-testid={selected && editable ? 'box-grip' : undefined}
                onPointerDown={(event) => {
                  if (!(selected && editable)) return;
                  event.stopPropagation();
                  begin(event, { kind: 'move', id: region.id, ...point(event), original: boxOf(region) });
                }}
              >
                {selected && editable ? '✥ ' : ''}
                {index + 1} {region.label}
              </span>
              {selected &&
                editable &&
                CORNERS.map((corner) => (
                  <span
                    key={corner}
                    className={`bbox-handle ${corner}`}
                    style={{ borderColor: color }}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      begin(event, { kind: 'resize', id: region.id, corner, original: boxOf(region) });
                    }}
                  />
                ))}
            </div>
          );
        })}
        {draft && (
          <div
            className="bbox draft"
            style={{
              left: `${draft.x}%`,
              top: `${draft.y}%`,
              width: `${draft.width}%`,
              height: `${draft.height}%`,
              borderColor: labelColor(editing!.control, editing!.activeLabel),
            }}
          />
        )}
      </div>
    </div>
  );
}
