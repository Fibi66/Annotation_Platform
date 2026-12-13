import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { REPO_PROJECTS, startServer, type TestServer } from './helpers';

let server: TestServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

describe("the admin's Definition tab", () => {
  it('gives every repo project as written, with its output format as JSON Schema and the rules it cannot express', async () => {
    server = await startServer(REPO_PROJECTS);
    const expected: Record<string, { rules: string[]; check: (schema: any) => void }> = {
      'call-transcripts': {
        rules: ['turns: end > start for every segment', 'turns: no two segments have the same id', 'turns[].transcript: must contain more than spaces'],
        check: (schema) => {
          expect(schema.properties.turns.items.required).toEqual(['id', 'label', 'start', 'end', 'transcript']);
          expect(schema.properties.turns.items.properties.label.enum).toEqual(['caller', 'agent']);
          expect(schema.properties.turns.items.properties.start.description).toBe('Seconds from the start of the clip');
        },
      },
      'street-objects': {
        rules: ['objects: x + width ≤ 100 and y + height ≤ 100 for every box (the box stays inside the image)', 'objects: no two boxes have the same id'],
        check: (schema) => {
          expect(schema.properties.objects.minItems).toBe(1);
          expect(schema.properties.objects.items.properties.x).toMatchObject({ type: 'number', minimum: 0, maximum: 100 });
          expect(schema.required).toEqual(['objects']);
        },
      },
      'code-correctness': {
        rules: ['reason: must contain more than spaces'],
        check: (schema) => {
          expect(schema.properties.verdict).toMatchObject({ enum: ['correct', 'buggy'], description: 'Is the code correct?' });
          expect(schema.additionalProperties).toBe(false);
        },
      },
    };
    for (const [id, want] of Object.entries(expected)) {
      const res = await server.as('ada')('GET', `/api/projects/${id}/admin/definition`);
      expect(res.status).toBe(200);
      expect(res.body.file).toBe(`projects/${id}/project.yaml`);
      expect(res.body.yaml).toBe(readFileSync(path.join(REPO_PROJECTS, id, 'project.yaml'), 'utf8'));
      expect(res.body.version).toMatch(/^[0-9a-f]{12}$/);
      expect(res.body.jsonSchema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
      expect(res.body.jsonSchema.type).toBe('object');
      for (const rule of want.rules) expect(res.body.rules).toContain(rule);
      expect(res.body.jsonSchema['x-rules']).toEqual(res.body.rules);
      want.check(res.body.jsonSchema);
    }
  });

  it('is for admins only', async () => {
    server = await startServer();
    expect((await server.as('sam')('GET', '/api/projects/call-transcripts/admin/definition')).status).toBe(403);
    expect((await server.as()('GET', '/api/projects/call-transcripts/admin/definition')).status).toBe(401);
  });
});
