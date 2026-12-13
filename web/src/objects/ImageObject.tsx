import type { MediaObjectProps } from './ObjectView';

/** An image. Boxes are drawn on it in a later step. */
export function ImageObject({ object, media }: MediaObjectProps) {
  return <img src={media.url} alt={object.title ?? object.name} style={{ maxWidth: '100%', display: 'block' }} />;
}
