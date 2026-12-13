// Small projects used by the service tests. They follow the same rules as real projects.

/** An image project whose data file mixes good and broken items. */
export const PHOTO_PROJECT = `name: Photo boxes
instructions: Box every person and car.
data:
  file: data/items.yaml
members:
  admin: [ada]
  worker: [wen, lin]
  reviewer: [sam, kai]
objects:
  - name: photo
    type: image
    value: $image
controls:
  - name: boxes
    type: bbox
    target: photo
    labels: [person, car]
    required: true
  - name: note
    type: text
review:
  checklist:
    - Every person and car has a box
    - Boxes are tight
`;

export const PHOTO_ITEMS = `- { id: a, image: media/a.jpg, place: Main St }
- { id: b, image: media/b.jpg }
- { id: c, image: media/missing.jpg }
- { id: d, image: ../outside.jpg }
- { id: a, image: media/a.jpg }
- { image: media/a.jpg }
- { id: e }
`;

/** A tiny valid JPEG-like file; the server only checks that media files exist. */
export const FAKE_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);

export function photoProjectFiles(): Record<string, string | Buffer> {
  return {
    'photos/project.yaml': PHOTO_PROJECT,
    'photos/data/items.yaml': PHOTO_ITEMS,
    'photos/media/a.jpg': FAKE_JPEG,
    'photos/media/b.jpg': FAKE_JPEG,
  };
}
