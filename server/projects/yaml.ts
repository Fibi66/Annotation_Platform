import { LineCounter, isMap, isNode, isScalar, parseDocument, type Document } from 'yaml';
import type { core } from 'zod';
import type { FileIssue, PathSegment } from '../../shared/api';

/** `['controls', 0, 'target']` -> `controls[0].target` */
export function formatPath(path: readonly PathSegment[]): string {
  let out = '';
  for (const seg of path) {
    if (typeof seg === 'number') out += `[${seg}]`;
    else out += out ? `.${seg}` : seg;
  }
  return out;
}

/** A parsed YAML file that can turn a value path back into line and column. */
export class YamlFile {
  readonly lineCounter = new LineCounter();
  readonly doc: Document.Parsed;

  constructor(
    readonly file: string,
    text: string,
  ) {
    this.doc = parseDocument(text, { lineCounter: this.lineCounter, uniqueKeys: true });
  }

  /**
   * The first syntax error (bad indentation, duplicate key, ...) with its position.
   * Later ones are usually knock-on effects of the first, so they are left out.
   */
  syntaxIssues(): FileIssue[] {
    return this.doc.errors.slice(0, 1).map((err) => {
      const pos = err.linePos?.[0] ?? { line: 1, col: 1 };
      const message = err.message.split('\n')[0].replace(/ at line \d+, column \d+:?$/, '');
      return { file: this.file, line: pos.line, col: pos.col, path: '', message };
    });
  }

  toJS(): unknown {
    return this.doc.toJS();
  }

  /**
   * Position of the node at `path`. Missing nodes fall back to the nearest parent.
   * With `key`, points at that key inside the map at `path` (used for unknown fields).
   */
  locate(path: readonly PathSegment[], key?: string): { line: number; col: number } {
    for (let n = path.length; n >= 0; n--) {
      const node = n === 0 ? this.doc.contents : this.doc.getIn(path.slice(0, n), true);
      if (!isNode(node) || !node.range) continue;
      if (key !== undefined && n === path.length && isMap(node)) {
        const pair = node.items.find((p) => isScalar(p.key) && String(p.key.value) === key);
        if (pair && isScalar(pair.key) && pair.key.range) return this.lineCounter.linePos(pair.key.range[0]);
      }
      return this.lineCounter.linePos(node.range[0]);
    }
    return { line: 1, col: 1 };
  }

  issue(path: readonly PathSegment[], message: string, key?: string): FileIssue {
    const { line, col } = this.locate(path, key);
    const full = key === undefined ? path : [...path, key];
    return { file: this.file, line, col, path: formatPath(full), message };
  }

  /** Turn Zod issues into located file issues. */
  zodIssues(issues: readonly core.$ZodIssue[]): FileIssue[] {
    const out: FileIssue[] = [];
    for (const issue of issues) {
      const path = issue.path.filter((p): p is string | number => typeof p !== 'symbol');
      if (issue.code === 'unrecognized_keys') {
        for (const key of issue.keys) out.push(this.issue(path, `unknown field "${key}"`, key));
      } else {
        out.push(this.issue(path, issue.message));
      }
    }
    return out.sort((a, b) => a.line - b.line || a.col - b.col);
  }
}
