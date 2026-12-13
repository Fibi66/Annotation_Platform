import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import type { FileIssue } from '../shared/api';
import { ProjectDefinitionSchema } from '../shared/definition/schema';
import { readDataFile } from '../server/projects/items';
import { definitionVersion, loadProject } from '../server/projects/loader';
import { displayPath, listProjectFolders, loadRegistry } from '../server/projects/registry';
import { loadUsers, UsersFileError } from '../server/projects/users';
import { REPO_PROJECTS } from './helpers';

const USERS = new Set(['ada', 'sam', 'wen', 'lin', 'kai', 'mia']);

/** A valid definition that the broken examples below each change in one place. */
const BASE = `name: Street objects
instructions: Draw a box around every object.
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
  - name: caption
    type: text
    value: $caption
controls:
  - name: boxes
    type: bbox
    target: photo
    labels: [person, car, bicycle, dog]
    required: true
  - name: visibility
    type: choice
    options: [visible, partly hidden]
    perRegion: true
    target: photo
review:
  checklist:
    - Every object has a box
`;

function edit(text: string, from: string, to: string): string {
  if (!text.includes(from)) throw new Error(`"${from}" is not in the definition`);
  return text.replace(from, to);
}

function load(text: string) {
  const dir = path.join(mkdtempSync(path.join(tmpdir(), 'apb-def-')), 'demo');
  mkdirSync(path.join(dir, 'data'), { recursive: true });
  writeFileSync(path.join(dir, 'project.yaml'), text);
  writeFileSync(path.join(dir, 'data', 'items.yaml'), '- { id: 1, image: media/a.jpg, caption: hi }\n');
  return loadProject(dir, 'projects/demo/project.yaml', USERS);
}

/** Line and column (1-based) of the n-th occurrence of needle. */
function pos(text: string, needle: string, nth = 1) {
  let index = -1;
  for (let i = 0; i < nth; i++) {
    index = text.indexOf(needle, index + 1);
    if (index === -1) throw new Error(`"${needle}" not found`);
  }
  const lines = text.slice(0, index).split('\n');
  return { line: lines.length, col: lines[lines.length - 1].length + 1 };
}

function expectOnly(issues: FileIssue[], expected: { at: { line: number; col: number }; path: string; message: string | RegExp }) {
  expect(issues).toHaveLength(1);
  const [issue] = issues;
  expect({ line: issue.line, col: issue.col }).toEqual(expected.at);
  expect(issue.path).toBe(expected.path);
  expect(issue.message).toMatch(expected.message);
  expect(issue.file).toBe('projects/demo/project.yaml');
}

describe('project definition checks', () => {
  it('accepts the base example', () => {
    const { project, issues } = load(BASE);
    expect(issues).toEqual([]);
    expect(project?.roles.get('kai')).toBe('reviewer');
  });

  it('reports a misspelled field at the field name', () => {
    const text = edit(BASE, '    required: true', '    requried: true');
    expectOnly(load(text).issues, { at: pos(text, 'requried'), path: 'controls[0].requried', message: 'unknown field "requried"' });
  });

  it('reports a target of the wrong object type', () => {
    const text = edit(BASE, '    target: photo\n    labels', '    target: caption\n    labels');
    expectOnly(load(text).issues, {
      at: pos(text, 'caption\n    labels'),
      path: 'controls[0].target',
      message: 'a bbox control needs an image object, but "caption" is text',
    });
  });

  it('reports a target that does not exist', () => {
    const text = edit(BASE, '    target: photo\n    labels', '    target: img\n    labels');
    expectOnly(load(text).issues, { at: pos(text, 'img'), path: 'controls[0].target', message: 'no object named "img"' });
  });

  it('allows only one region control per object', () => {
    const text = edit(BASE, '  - name: visibility', '  - name: more_boxes\n    type: bbox\n    target: photo\n    labels: [tree]\n  - name: visibility');
    expectOnly(load(text).issues, {
      at: pos(text, 'photo', 3),
      path: 'controls[1].target',
      message: /object "photo" already has a region control \("boxes"\)/,
    });
  });

  it('requires a target for perRegion controls', () => {
    const text = edit(BASE, '    perRegion: true\n    target: photo\n', '    perRegion: true\n');
    expectOnly(load(text).issues, { at: pos(text, 'perRegion'), path: 'controls[1].perRegion', message: /perRegion needs a target/ });
  });

  it('requires a region control on the target of a perRegion control', () => {
    const text = edit(BASE, '    perRegion: true\n    target: photo', '    perRegion: true\n    target: caption');
    expectOnly(load(text).issues, {
      at: pos(text, 'caption', 3),
      path: 'controls[1].target',
      message: /has no bbox or segments control/,
    });
  });

  it('rejects a target on a control without perRegion', () => {
    const text = edit(BASE, '    perRegion: true\n', '');
    expectOnly(load(text).issues, { at: pos(text, 'target', 2), path: 'controls[1].target', message: /only a control with perRegion: true/ });
  });

  it('reports a duplicate name at the second use', () => {
    const text = edit(BASE, '  - name: caption', '  - name: boxes');
    expectOnly(load(text).issues, { at: pos(text, 'boxes', 2), path: 'controls[0].name', message: /"boxes" is already used/ });
  });

  it('reports a member who is not in users.yaml', () => {
    const text = edit(BASE, 'reviewer: [sam, kai]', 'reviewer: [sam, bob]');
    expectOnly(load(text).issues, { at: pos(text, 'bob'), path: 'members.reviewer[1]', message: 'there is no user "bob" in users.yaml' });
  });

  it('reports a person listed under two roles', () => {
    const text = edit(BASE, 'reviewer: [sam, kai]', 'reviewer: [sam, lin]');
    expectOnly(load(text).issues, { at: pos(text, 'lin', 2), path: 'members.reviewer[1]', message: /"lin" is already worker/ });
  });

  it('requires at least one reviewer', () => {
    const text = edit(BASE, 'reviewer: [sam, kai]', 'reviewer: []');
    expectOnly(load(text).issues, { at: pos(text, '[]'), path: 'members.reviewer', message: 'add at least one reviewer' });
  });

  it('reports an unknown control type at the type', () => {
    const text = edit(BASE, 'type: bbox', 'type: polygon');
    expectOnly(load(text).issues, { at: pos(text, 'polygon'), path: 'controls[0].type', message: /type must be one of bbox, segments, choice, text/ });
  });

  it('requires value to be written as $field', () => {
    const text = edit(BASE, 'value: $image', 'value: image');
    const at = pos(text, 'value: image');
    expectOnly(load(text).issues, { at: { line: at.line, col: at.col + 'value: '.length }, path: 'objects[0].value', message: /\$field/ });
  });

  it('rejects repeated labels and too few options', () => {
    const text = edit(edit(BASE, '[person, car, bicycle, dog]', '[person, car, person]'), '[visible, partly hidden]', '[visible]');
    const { issues } = load(text);
    expect(issues.map((i) => [i.path, i.message])).toEqual([
      ['controls[0].labels[2]', '"person" is listed twice'],
      ['controls[1].options', 'list at least 2 options'],
    ]);
  });

  it('reports a missing required field at the nearest parent', () => {
    const text = edit(BASE, 'review:\n  checklist:\n    - Every object has a box\n', '');
    const { issues } = load(text);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ line: 1, col: 1, path: 'review', message: 'required field is missing' });
  });

  it('reports a data file outside the project folder', () => {
    const text = edit(BASE, 'file: data/items.yaml', 'file: ../elsewhere.yaml');
    expectOnly(load(text).issues, { at: pos(text, '../elsewhere.yaml'), path: 'data.file', message: /inside the project folder/ });
  });

  it('reports a data file that does not exist', () => {
    const text = edit(BASE, 'file: data/items.yaml', 'file: data/missing.yaml');
    expectOnly(load(text).issues, { at: pos(text, 'data/missing.yaml'), path: 'data.file', message: 'file not found: data/missing.yaml' });
  });

  it('reports YAML syntax errors with their position', () => {
    const text = edit(BASE, '    type: image', '   type: image');
    const { issues } = load(text);
    expect(issues).toHaveLength(1);
    expect(issues[0].line).toBe(pos(text, '   type: image').line);
  });
});

describe('definition version', () => {
  const version = (text: string) => definitionVersion(ProjectDefinitionSchema.parse(parse(text)));
  const base = version(BASE);

  it('ignores members, name and instructions', () => {
    expect(version(edit(BASE, 'worker: [wen, lin]', 'worker: [wen]'))).toBe(base);
    expect(version(edit(BASE, 'name: Street objects', 'name: Street scenes'))).toBe(base);
    expect(version(edit(BASE, 'Draw a box around every object.', 'Box everything.'))).toBe(base);
  });

  it('ignores the order of keys', () => {
    expect(version(edit(BASE, '    type: image\n    value: $image', '    value: $image\n    type: image'))).toBe(base);
  });

  it('changes when a control or the checklist changes', () => {
    expect(version(edit(BASE, '[person, car, bicycle, dog]', '[person, car]'))).not.toBe(base);
    expect(version(edit(BASE, '- Every object has a box', '- Every object has a tight box'))).not.toBe(base);
  });
});

describe('users.yaml', () => {
  function write(text: string): string {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'apb-users-')), 'users.yaml');
    writeFileSync(file, text);
    return file;
  }

  function issuesOf(text: string): string[] {
    try {
      loadUsers(write(text), 'projects/users.yaml');
    } catch (err) {
      expect(err).toBeInstanceOf(UsersFileError);
      return (err as UsersFileError).issues.map((i) => `${i.file}:${i.line}:${i.col} ${i.path}: ${i.message}`);
    }
    throw new Error('expected loadUsers to throw');
  }

  const ADA = '  - { id: ada, name: Ada Park, email: ada@example.com }\n';

  it('stops with line and column when an entry is broken', () => {
    expect(issuesOf(`users:\n${ADA}  - { id: Sam, email: sam }\n`)).toEqual([
      'projects/users.yaml:3:5 users[1].name: required field is missing',
      'projects/users.yaml:3:11 users[1].id: use lowercase letters, digits, "-" and "_", starting with a letter',
      'projects/users.yaml:3:23 users[1].email: must be an email address, like ada@example.com',
    ]);
  });

  it('stops on a duplicate user id or email', () => {
    expect(issuesOf(`users:\n${ADA}  - { id: ada, name: Another Ada, email: ADA@example.com }\n`)).toEqual([
      'projects/users.yaml:3:11 users[1].id: duplicate user id "ada"',
      'projects/users.yaml:3:42 users[1].email: duplicate email "ADA@example.com"',
    ]);
  });

  it('stops on a password that is not a hash', () => {
    expect(issuesOf('users:\n  - { id: ada, name: Ada Park, email: ada@example.com, password: hunter22 }\n')).toEqual([
      'projects/users.yaml:2:66 users[0].password: must be a password hash; set it with npm run set-password',
    ]);
  });

  it('stops on a YAML syntax error', () => {
    const file = write('users:\n  - id: ada\n   name: Ada\n');
    expect(() => loadUsers(file, 'projects/users.yaml')).toThrow(UsersFileError);
  });
});

describe('sample projects', () => {
  const userIds = new Set(loadUsers(path.join(REPO_PROJECTS, 'users.yaml')).map((u) => u.id));

  // Walks every folder in projects/, so a new project is checked without changing this test.
  for (const id of listProjectFolders(REPO_PROJECTS)) {
    it(`${id} loads without problems, and every item in its data file can be imported`, () => {
      const { project, issues } = loadProject(path.join(REPO_PROJECTS, id), displayPath(REPO_PROJECTS, id, 'project.yaml'), userIds);
      expect(issues).toEqual([]);
      const data = readDataFile(project!);
      expect(data.fileError ?? null).toBeNull();
      expect(data.problems).toEqual([]);
      expect(data.entries.length).toBeGreaterThan(0);
    });
  }

  it('skips only the broken project and keeps the others', () => {
    const registry = loadRegistry(REPO_PROJECTS);
    expect(registry.failures).toEqual([]);
    expect(registry.projects.size).toBe(listProjectFolders(REPO_PROJECTS).length);
  });
});
