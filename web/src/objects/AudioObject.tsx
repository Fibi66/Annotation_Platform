import { Alert, Button, Group, Kbd, Loader, SegmentedControl, Slider, Text } from '@mantine/core';
import { IconPlayerPauseFilled, IconPlayerPlayFilled } from '@tabler/icons-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import WaveSurfer from 'wavesurfer.js';
import HoverPlugin from 'wavesurfer.js/dist/plugins/hover.esm.js';
import RegionsPlugin, { type Region as Shape } from 'wavesurfer.js/dist/plugins/regions.esm.js';
import TimelinePlugin from 'wavesurfer.js/dist/plugins/timeline.esm.js';
import type { Region } from '../../../shared/annotation/schema';
import { formatSeconds, labelColor, newRegionId } from '../regions';
import type { MediaObjectProps } from './ObjectView';

type Regions = ReturnType<typeof RegionsPlugin.create>;
type Segment = { id: string; label: string; start: number; end: number };

/** Segments shorter than this (seconds) count as a click, not a segment. */
const MIN_LENGTH = 0.1;
/** The id of the line that shows a marked start. It is never part of the answer. */
const MARK = 'marked-start';
const SPEEDS = ['0.75', '1', '1.5'];
const round = (n: number) => Math.round(n * 100) / 100;
const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
/** Space on a focused button already presses that button. */
const pressable = (target: EventTarget | null) =>
  target instanceof HTMLElement && !!target.closest('button, a, [role="button"], [role="slider"], [role="radio"], [role="checkbox"], [role="tab"]');

/** Hand focus back to the page, so Space plays again after using a control. */
const blur = () => (document.activeElement as HTMLElement | null)?.blur();

// Space plays the audio object used last, or the first one on the page.
const mounted: symbol[] = [];
let lastUsed: symbol | null = null;

/** The label tag shown at the top left of a segment. */
function tag(text: string, color: string): HTMLElement {
  const el = document.createElement('div');
  el.textContent = text;
  Object.assign(el.style, {
    width: 'fit-content',
    padding: '0 5px',
    background: color,
    color: '#fff',
    fontSize: '11px',
    fontWeight: '600',
    lineHeight: '16px',
    whiteSpace: 'nowrap',
    borderRadius: '0 0 3px 0',
    pointerEvents: 'none',
  });
  return el;
}

/**
 * An audio clip with its waveform, and the segments of its segments control on
 * top. A new segment gets the active label. To mark one without dragging, put
 * the cursor where it starts (click the waveform, or pause there) and press
 * "Mark start" or [, then put the cursor where it ends and press "Mark end" or ].
 * Dragging across empty waveform marks one too. A click selects a segment (and
 * moves the play cursor). The selected segment can be moved, and resized by its
 * edges; Delete removes it, and Escape clears the selection and a marked start.
 * Space plays and pauses. Times are seconds with two decimals, kept inside the
 * clip; the server does not know the clip length.
 */
export function AudioObject({ object, media, regions: editing }: MediaObjectProps) {
  const container = useRef<HTMLDivElement>(null);
  const player = useRef<{ ws: WaveSurfer; shapes: Regions } | null>(null);
  // Event handlers registered once read the latest props from here.
  const latest = useRef(editing);
  useLayoutEffect(() => {
    latest.current = editing;
  });
  const syncing = useRef(false);
  const shapeClicked = useRef(false);
  // Where the last press on the waveform started and ended, in seconds (see region-created).
  const press = useRef<{ from: number; to: number } | null>(null);
  // The start marked with "Mark start", in seconds. The ref copy is for handlers registered once.
  const [markedStart, setMarkedStart] = useState<number | null>(null);
  const marked = useRef<number | null>(null);
  // What "Mark start" and "Mark end" do; set up with the player.
  const marking = useRef<{ start: () => void; end: () => void } | null>(null);
  const [me] = useState(() => Symbol(object.name));
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [speed, setSpeed] = useState('1');
  const editable = !!editing?.onChange;

  useEffect(() => {
    const shapes = RegionsPlugin.create();
    const ws = WaveSurfer.create({
      container: container.current!,
      url: media.url,
      height: 112,
      waveColor: '#adb5bd',
      progressColor: '#495057',
      cursorColor: '#e03131',
      cursorWidth: 2,
      normalize: true,
      plugins: [
        shapes,
        TimelinePlugin.create({ height: 16, style: { fontSize: '10px', color: '#868e96' } }),
        HoverPlugin.create({ lineColor: '#495057', labelBackground: '#495057', labelColor: '#fff', labelSize: '10px', formatTimeCallback: formatSeconds }),
      ],
    });
    player.current = { ws, shapes };
    setReady(false);
    setFailed(null);
    setTime(0);
    setPlaying(false);
    const setMark = (seconds: number | null) => {
      marked.current = seconds;
      setMarkedStart(seconds);
    };
    setMark(null);

    ws.on('ready', (seconds) => {
      setDuration(seconds);
      setReady(true);
    });
    ws.on('timeupdate', setTime);
    ws.on('play', () => setPlaying(true));
    ws.on('pause', () => setPlaying(false));
    ws.on('error', (error) => setFailed(error.message || String(error)));

    /** A new segment between two times (in either order) with the active label, or null if it is too short. */
    const segment = (from: number, to: number): Segment | null => {
      const e = latest.current;
      const last = Math.floor(ws.getDuration() * 100) / 100;
      const start = round(Math.min(from, to));
      const end = Math.min(round(Math.max(from, to)), last);
      if (!e?.onChange || end - start < MIN_LENGTH) return null;
      return { id: newRegionId(e.regions), label: e.activeLabel, start, end };
    };
    /** Add a new segment to the answer, in time order so the list reads like the call, and select it. */
    const keep = (added: Segment) => {
      const e = latest.current!;
      e.onChange!([...e.regions, added].sort((a, b) => Number(a.start) - Number(b.start)));
      e.onSelect(added.id);
    };
    marking.current = {
      start: () => {
        if (latest.current?.onChange) setMark(round(ws.getCurrentTime()));
      },
      end: () => {
        const added = marked.current === null ? null : segment(marked.current, ws.getCurrentTime());
        if (!added) return;
        setMark(null);
        keep(added);
      },
    };

    // A click on the waveform moves the cursor there; outside a segment it also clears the selection.
    ws.on('click', () => {
      if (!shapeClicked.current) latest.current?.onSelect(null);
      shapeClicked.current = false;
    });
    shapes.on('region-clicked', (shape) => {
      if (shape.id === MARK) return;
      shapeClicked.current = true;
      latest.current?.onSelect(shape.id);
    });
    shapes.on('region-double-clicked', (shape) => shape.play(true));
    shapes.on('region-created', (shape) => {
      if (syncing.current || shape.id === MARK) return;
      // The user dragged out a new segment: keep it if it is long enough, under our own id.
      // The plugin starts a dragged segment a few pixels wide, so take its ends from the pointer instead.
      const p = press.current;
      const added = segment(p ? p.from : shape.start, p ? p.to : shape.end);
      if (!added) {
        shape.remove();
        return;
      }
      shape.setOptions({ id: added.id, start: added.start, end: added.end });
      keep(added);
    });
    shapes.on('region-updated', (shape) => {
      const e = latest.current;
      if (!e?.onChange || shape.id === MARK) return;
      const start = round(shape.start);
      const end = Math.min(round(shape.end), Math.floor(ws.getDuration() * 100) / 100);
      e.onChange(e.regions.map((r) => (r.id === shape.id ? { ...r, start, end } : r)));
    });

    // Capture phase on window, so these run before the plugin's own pointer handlers.
    const at = (event: PointerEvent) => {
      const rect = ws.getWrapper().getBoundingClientRect();
      return Math.min(Math.max(((event.clientX - rect.left) / rect.width) * ws.getDuration(), 0), ws.getDuration());
    };
    const down = (event: PointerEvent) => {
      const inside = event.target instanceof Node && container.current?.contains(event.target);
      press.current = inside ? { from: at(event), to: at(event) } : null;
    };
    const up = (event: PointerEvent) => {
      if (press.current) press.current.to = at(event);
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);

    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      marking.current = null;
      player.current = null;
      ws.destroy();
    };
  }, [media.url]);

  // Draw the model's segments: add new ones, update changed ones, drop removed ones.
  const regions = editing?.regions;
  const selectedId = editing?.selectedId ?? null;
  const control = editing?.control;
  const invalidKey = editing ? [...editing.invalidIds].sort().join(' ') : '';
  useEffect(() => {
    const p = player.current;
    if (!p || !ready) return;
    const shown = new Map(p.shapes.getRegions().filter((shape) => shape.id !== MARK).map((shape) => [shape.id, shape]));
    const invalid = new Set(invalidKey.split(' '));
    syncing.current = true;
    try {
      (regions ?? []).forEach((region: Region, index) => {
        const start = Number(region.start);
        const end = Number(region.end);
        const selected = region.id === selectedId;
        const color = control ? labelColor(control, region.label) : '#868e96';
        const fill = `${color}${selected ? '59' : '2e'}`;
        const text = `${index + 1} ${region.label}`;
        const movable = editable && selected;
        let shape: Shape | undefined = shown.get(region.id);
        shown.delete(region.id);
        if (!shape) shape = p.shapes.addRegion({ id: region.id, start, end, color: fill, drag: movable, resize: movable });
        if (shape.start !== start || shape.end !== end) shape.setOptions({ start, end });
        if (shape.color !== fill) shape.setOptions({ color: fill });
        if (shape.drag !== movable) shape.setOptions({ drag: movable });
        if (shape.resize !== movable) shape.setOptions({ resize: movable });
        if (shape.content?.textContent !== text) shape.setOptions({ content: tag(text, color) });
        const el = shape.element;
        if (el) {
          el.dataset.testid = `segment-${index}`;
          el.toggleAttribute('data-selected', selected);
          el.style.outline = invalid.has(region.id) ? '2px dashed #fa5252' : selected ? `2px solid ${color}` : '';
          el.style.outlineOffset = '-2px';
          el.title = `${region.label} ${formatSeconds(start)} – ${formatSeconds(end)}`;
        }
      });
      for (const stale of shown.values()) stale.remove();
    } finally {
      syncing.current = false;
    }
  }, [ready, regions, selectedId, control, invalidKey, editable]);

  // Dragging across the waveform marks a new segment, in the color of the active label.
  const activeColor = editable && editing ? labelColor(editing.control, editing.activeLabel) : null;
  useEffect(() => {
    const p = player.current;
    if (!p || !ready || !activeColor) return;
    return p.shapes.enableDragSelection({ color: `${activeColor}40` });
  }, [ready, activeColor]);

  // A marked start shows as a line on the waveform until "Mark end" or Escape.
  useEffect(() => {
    const p = player.current;
    if (!p || !ready || markedStart === null) return;
    const color = activeColor ?? '#495057';
    const line = p.shapes.addRegion({ id: MARK, start: markedStart, color, drag: false, resize: false, content: tag('start', color) });
    if (line.element) {
      line.element.style.pointerEvents = 'none';
      line.element.dataset.testid = 'marked-start';
    }
    return () => line.remove();
  }, [ready, markedStart, activeColor]);

  // Zoom is a multiple of the width that fits the whole clip.
  const zoomed = useRef(false);
  useEffect(() => {
    const p = player.current;
    if (!p || !ready || (zoom <= 1 && !zoomed.current)) return;
    zoomed.current = zoom > 1;
    p.ws.zoom(zoom <= 1 ? 0 : (container.current!.clientWidth / Math.max(duration, 1)) * zoom);
  }, [ready, zoom, duration]);

  useEffect(() => {
    player.current?.ws.setPlaybackRate(Number(speed), true);
  }, [speed, ready]);

  useEffect(() => {
    mounted.push(me);
    const onKey = (event: KeyboardEvent) => {
      if (typing(event.target) || (lastUsed ?? mounted[0]) !== me) return;
      if (event.key === ' ' && !pressable(event.target)) {
        event.preventDefault();
        void player.current?.ws.playPause();
        return;
      }
      // [ and ] mark where a new segment starts and ends, at the cursor.
      if ((event.key === '[' || event.key === ']') && !event.metaKey && !event.ctrlKey && !event.altKey) {
        if (!latest.current?.onChange) return;
        event.preventDefault();
        if (event.key === '[') marking.current?.start();
        else marking.current?.end();
        return;
      }
      if (event.key === 'Escape' && marked.current !== null) {
        marked.current = null;
        setMarkedStart(null);
      }
      const e = latest.current;
      if (!e?.selectedId) return;
      if (event.key === 'Escape') e.onSelect(null);
      if (e.onChange && (event.key === 'Delete' || event.key === 'Backspace')) {
        event.preventDefault();
        e.onChange(e.regions.filter((r) => r.id !== e.selectedId));
        e.onSelect(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      mounted.splice(mounted.indexOf(me), 1);
      if (lastUsed === me) lastUsed = null;
    };
  }, [me]);

  const playSelected = () => {
    const p = player.current;
    p?.shapes
      .getRegions()
      .find((shape) => shape.id === selectedId)
      ?.play(true);
  };

  return (
    <div onPointerDownCapture={() => (lastUsed = me)} data-testid={`audio-${object.name}`}>
      {failed && (
        <Alert color="red" title="Could not load the audio" mb="xs">
          {failed}
        </Alert>
      )}
      <div ref={container} className={`waveform${editable ? ' editable' : ''}`} data-ready={ready || undefined} data-testid={`waveform-${object.name}`} />
      {!ready && !failed && (
        <Group gap="xs" mt={4}>
          <Loader size="xs" />
          <Text size="xs" c="dimmed">
            Loading audio…
          </Text>
        </Group>
      )}
      <Group justify="space-between" gap="sm" mt="xs">
        <Group gap="xs">
          {/* These buttons do not keep focus, so Space keeps playing and pausing. */}
          <Button
            size="compact-sm"
            w={84}
            onClick={() => void player.current?.ws.playPause()}
            onMouseDown={(event) => event.preventDefault()}
            disabled={!ready}
            leftSection={playing ? <IconPlayerPauseFilled size={13} /> : <IconPlayerPlayFilled size={13} />}
            data-testid="audio-play"
          >
            {playing ? 'Pause' : 'Play'}
          </Button>
          {editable && (
            <>
              <Button
                size="compact-sm"
                variant="default"
                onClick={() => marking.current?.start()}
                onMouseDown={(event) => event.preventDefault()}
                disabled={!ready}
                rightSection={<Kbd size="xs">[</Kbd>}
                title="Mark where a new segment starts, at the cursor"
                data-testid="mark-start"
              >
                Mark start
              </Button>
              <Button
                size="compact-sm"
                variant={markedStart === null ? 'default' : 'light'}
                onClick={() => marking.current?.end()}
                onMouseDown={(event) => event.preventDefault()}
                disabled={!ready || markedStart === null}
                rightSection={<Kbd size="xs">]</Kbd>}
                title="Mark where it ends, at the cursor, and add the segment"
                data-testid="mark-end"
              >
                Mark end
              </Button>
            </>
          )}
          <Button
            size="compact-sm"
            variant="light"
            onClick={playSelected}
            onMouseDown={(event) => event.preventDefault()}
            disabled={!ready || !selectedId}
            data-testid="audio-play-segment"
          >
            Play segment
          </Button>
          <Text size="sm" ff="monospace" c="dimmed" data-testid="audio-time">
            {formatSeconds(time)} / {formatSeconds(duration)}
          </Text>
        </Group>
        <Group gap="md">
          <SegmentedControl
            size="xs"
            value={speed}
            onChange={(value) => {
              setSpeed(value);
              blur();
            }}
            data={SPEEDS.map((s) => ({ value: s, label: `${s}×` }))}
            aria-label="Speed"
          />
          <Group gap={6} wrap="nowrap">
            <Text size="xs" c="dimmed">
              Zoom
            </Text>
            <Slider
              w={96}
              size="sm"
              min={1}
              max={10}
              step={0.5}
              value={zoom}
              onChange={setZoom}
              onChangeEnd={blur}
              label={(v) => `${v}×`}
              disabled={!ready}
              aria-label="Zoom"
            />
          </Group>
        </Group>
      </Group>
    </div>
  );
}
