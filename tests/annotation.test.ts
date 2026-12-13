import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { buildAnnotationSchema, checkAnnotation } from '../shared/annotation/schema';
import { ProjectDefinitionSchema } from '../shared/definition/schema';
import { PHOTO_PROJECT } from './fixtures';

// The output format is derived from the controls; these check the region rules on the photo fixture.
const schema = buildAnnotationSchema(ProjectDefinitionSchema.parse(parse(PHOTO_PROJECT)));
const box = (over: Record<string, unknown> = {}) => ({ id: 'r1', label: 'person', x: 10, y: 10, width: 20, height: 30, ...over });
const issues = (value: unknown) => {
  const res = checkAnnotation(schema, value);
  return res.ok ? [] : res.issues;
};

describe('annotation format from controls', () => {
  it('accepts boxes inside the image with known labels', () => {
    expect(checkAnnotation(schema, { boxes: [box(), box({ id: 'r2', label: 'car', x: 80, width: 20 })] })).toMatchObject({ ok: true });
  });

  it('asks for at least one box when the region control is required', () => {
    expect(issues({})).toEqual([{ path: ['boxes'], message: 'Add at least one box' }]);
    expect(issues({ boxes: [] })).toEqual([{ path: ['boxes'], message: 'Add at least one box' }]);
  });

  it('points at the field of the box that is wrong', () => {
    expect(issues({ boxes: [box({ x: 90, width: 20 })] })).toEqual([
      { path: ['boxes', 0, 'width'], message: 'the box goes past the right edge (x + width > 100)' },
    ]);
    expect(issues({ boxes: [box({ label: 'tree' })] })).toEqual([{ path: ['boxes', 0, 'label'], message: 'Pick one of: person, car' }]);
    expect(issues({ boxes: [box({ height: 0 })] })).toEqual([{ path: ['boxes', 0, 'height'], message: 'height must be more than 0' }]);
  });

  it('rejects two boxes with the same id and unknown fields on a box', () => {
    expect(issues({ boxes: [box(), box()] })).toEqual([{ path: ['boxes', 1, 'id'], message: 'another box already has the id "r1"' }]);
    expect(issues({ boxes: [box({ color: 'red' })] })).toEqual([{ path: ['boxes', 0, 'color'], message: 'unknown field "color"' }]);
  });

  it('allows an optional text control to be left out', () => {
    expect(checkAnnotation(schema, { boxes: [box()], note: 'busy street' })).toMatchObject({ ok: true });
  });
});
