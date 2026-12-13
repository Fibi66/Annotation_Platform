import type { MediaObjectProps } from './ObjectView';

/** An audio clip. Segments are marked on its waveform in a later step. */
export function AudioObject({ media }: MediaObjectProps) {
  return <audio src={media.url} controls style={{ width: '100%' }} />;
}
