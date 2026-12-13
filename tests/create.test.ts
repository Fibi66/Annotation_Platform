import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DraftCheckResponse, PortalResponse, TemplatesResponse } from '../shared/api';
import { loadRegistry } from '../server/projects/registry';
import { REPO_PROJECTS, startServer, type TestServer } from './helpers';

let server: TestServer;
let createdDir: string;

beforeEach(async () => {
  createdDir = path.join(mkdtempSync(path.join(tmpdir(), 'apb-created-')), 'projects');
  server = await startServer(REPO_PROJECTS, createdDir);
});
afterEach(() => server.close());

async function templates(user = 'ada') {
  const res = await server.as(user)('GET', '/api/new-project/templates');
  return res.body as TemplatesResponse;
}

describe('new projects', () => {
  it('lets only people who run a project start one', async () => {
    // Sam works and reviews, but runs nothing.
    const res = await server.as('sam')('GET', '/api/new-project/templates');
    expect(res.status).toBe(403);
    expect((await server.as('sam')('POST', '/api/projects', { id: 'x', yaml: 'name: x', from: null, data: 'a' })).status).toBe(403);
    expect((await server.as()('GET', '/api/new-project/templates')).status).toBe(401);
  });

  it('offers a blank start and a copy of each project I run, all valid as they are', async () => {
    const { templates: list } = await templates();
    expect(list.map((t) => t.from)).toEqual([null, 'call-transcripts', 'code-correctness', 'llm-rating', 'street-objects']);
    for (const t of list) {
      const check = (await server.as('ada')('POST', '/api/new-project/check', { yaml: t.yaml, from: t.from, data: t.data })).body as DraftCheckResponse;
      expect(check.issues, t.name).toEqual([]);
      expect(check.sample, t.name).not.toBeNull();
    }
    const street = list.find((t) => t.from === 'street-objects')!;
    expect(street.yaml).toMatch(/^name: Street objects copy$/m);
    expect(street.yaml).toContain('labels: [person, car, bicycle, dog]');
    expect(street.items).toBe(8);
  });

  it('points at the line of each problem while the definition is written', async () => {
    const { templates: list } = await templates();
    const blank = list[0];
    const broken = blank.yaml.replace('type: choice', 'type: choose').replace('worker: [sam]', 'worker: [nobody]');
    const check = (await server.as('ada')('POST', '/api/new-project/check', { yaml: broken, from: null, data: blank.data })).body as DraftCheckResponse;
    expect(check.definition).toBeNull();
    expect(check.issues.map((i) => i.message).join(' | ')).toMatch(/type must be one of/);
    const line = broken.split('\n').findIndex((l) => l.includes('type: choose')) + 1;
    expect(check.issues[0].line).toBe(line);

    const stranger = blank.yaml.replace('worker: [sam]', 'worker: [nobody]');
    const second = (await server.as('ada')('POST', '/api/new-project/check', { yaml: stranger, from: null })).body as DraftCheckResponse;
    expect(second.issues).toMatchObject([{ path: 'members.worker[0]', message: 'there is no user "nobody" in users.yaml' }]);

    const withoutMe = blank.yaml.replace('admin: [ada]', 'admin: [kai]');
    const third = (await server.as('ada')('POST', '/api/new-project/check', { yaml: withoutMe, from: null })).body as DraftCheckResponse;
    expect(third.issues.map((i) => i.message)).toContain('add yourself ("ada") as an admin');
  });

  it('copies a project with its items and media, serves it at once, and keeps it after a restart', async () => {
    const { templates: list } = await templates();
    const street = list.find((t) => t.from === 'street-objects')!;
    const yaml = street.yaml.replace('labels: [person, car, bicycle, dog]', 'labels: [person, car, bicycle, dog, cat]');
    const res = await server.as('ada')('POST', '/api/projects', { id: 'street-cats', yaml, from: 'street-objects', data: null });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: 'street-cats' });

    const dir = path.join(createdDir, 'street-cats');
    expect(readFileSync(path.join(dir, 'project.yaml'), 'utf8')).toBe(yaml);
    expect(existsSync(path.join(dir, 'data', 'items.yaml'))).toBe(true);
    expect(readdirSync(createdDir)).toEqual(['street-cats']);

    const portal = (await server.as('ada')('GET', '/api/portal')).body as PortalResponse;
    expect(portal.projects.find((p) => p.id === 'street-cats')).toMatchObject({ role: 'admin', name: 'Street objects copy' });
    const imported = await server.as('ada')('POST', '/api/projects/street-cats/admin/import');
    expect(imported.body).toMatchObject({ imported: 8, problems: [] });
    const project = await server.as('ada')('GET', '/api/projects/street-cats');
    expect(project.body.project.definition.controls[0].labels).toContain('cat');
    expect((await server.as('wen')('GET', '/api/projects/street-cats')).body.role).toBe('worker');

    const again = loadRegistry(REPO_PROJECTS, server.ctx.db, createdDir);
    expect(again.projects.get('street-cats')?.file).toBe(`${path.basename(path.dirname(createdDir))}/projects/street-cats/project.yaml`);
    expect(again.failures).toEqual([]);
  });

  it('writes pasted items as the data file of a blank project', async () => {
    const { templates: list } = await templates();
    const blank = list[0];
    const res = await server.as('ada')('POST', '/api/projects', { id: 'tones', yaml: blank.yaml, from: null, data: blank.data });
    expect(res.status).toBe(201);
    const imported = await server.as('ada')('POST', '/api/projects/tones/admin/import');
    expect(imported.body).toMatchObject({ imported: 3, problems: [] });
  });

  it('refuses a taken or malformed id, missing items and a broken definition, leaving nothing behind', async () => {
    const { templates: list } = await templates();
    const blank = list[0];
    const post = (body: object) => server.as('ada')('POST', '/api/projects', { yaml: blank.yaml, from: null, data: blank.data, ...body });

    expect((await post({ id: 'street-objects' })).body.error.code).toBe('id_taken');
    expect((await post({ id: 'Bad Id' })).status).toBe(400);
    expect((await post({ id: '../escape' })).status).toBe(400);
    expect((await post({ id: 'empty', data: '  ' })).status).toBe(400);
    const broken = await post({ id: 'broken', yaml: blank.yaml.replace('options: [positive, negative, neutral]', 'options: [only]') });
    expect(broken.status).toBe(422);
    expect(broken.body.error.message).toMatch(/^project\.yaml:\d+:\d+ controls\[0\]\.options/);
    const outside = await post({ id: 'outside', yaml: blank.yaml.replace('file: data/items.jsonl', 'file: ../items.jsonl') });
    expect(outside.status).toBe(400);
    expect((await post({ id: 'stolen', from: 'nope' })).status).toBe(400);

    expect(existsSync(createdDir) ? readdirSync(createdDir) : []).toEqual([]);
  });
});
