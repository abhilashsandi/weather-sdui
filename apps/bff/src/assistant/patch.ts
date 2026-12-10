/**
 * RFC 6902 JSON Patch, the parts the assistant uses: add, remove, replace and move. It works on
 * a copy, refuses prototype names, and only touches `/spec/...`, so a proposal can never change
 * which screen a layout is or its version.
 */
export type PatchOp =
  | { op: 'add'; path: string; value: unknown }
  | { op: 'replace'; path: string; value: unknown }
  | { op: 'remove'; path: string }
  | { op: 'move'; from: string; path: string };

const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor']);

export class PatchError extends Error {}

/** `/spec/elements/page/children/0` → ['spec', 'elements', 'page', 'children', '0'] */
function parsePointer(pointer: string): string[] {
  if (!pointer.startsWith('/spec/')) throw new PatchError(`${pointer}: only paths under /spec may change`);
  const parts = pointer
    .slice(1)
    .split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'));
  if (parts.some((part) => FORBIDDEN.has(part))) throw new PatchError(`${pointer}: not allowed`);
  return parts;
}

type Container = Record<string, unknown> | unknown[];

function parentOf(doc: unknown, parts: string[], pointer: string): { parent: Container; key: string } {
  let node = doc;
  for (const part of parts.slice(0, -1)) {
    if (Array.isArray(node)) node = node[Number(part)];
    else if (typeof node === 'object' && node !== null && Object.hasOwn(node, part)) node = (node as Record<string, unknown>)[part];
    else throw new PatchError(`${pointer}: ${part} does not exist`);
  }
  if (typeof node !== 'object' || node === null) throw new PatchError(`${pointer}: the parent is not an object or a list`);
  return { parent: node as Container, key: parts.at(-1)! };
}

function index(list: unknown[], key: string, pointer: string, adding: boolean): number {
  if (adding && key === '-') return list.length;
  if (!/^\d+$/.test(key)) throw new PatchError(`${pointer}: ${key} is not a list position`);
  const at = Number(key);
  if (at > list.length || (!adding && at === list.length)) throw new PatchError(`${pointer}: position ${at} is past the end`);
  return at;
}

function take(doc: unknown, pointer: string): unknown {
  const { parent, key } = parentOf(doc, parsePointer(pointer), pointer);
  if (Array.isArray(parent)) return parent.splice(index(parent, key, pointer, false), 1)[0];
  if (!Object.hasOwn(parent, key)) throw new PatchError(`${pointer}: nothing there to remove`);
  const value = parent[key];
  delete parent[key];
  return value;
}

function put(doc: unknown, pointer: string, value: unknown, replace: boolean) {
  const { parent, key } = parentOf(doc, parsePointer(pointer), pointer);
  if (Array.isArray(parent)) {
    const at = index(parent, key, pointer, !replace);
    parent.splice(at, replace ? 1 : 0, value);
    return;
  }
  if (replace && !Object.hasOwn(parent, key)) throw new PatchError(`${pointer}: nothing there to replace`);
  parent[key] = value;
}

/** Applies the operations in order to a copy of `doc`. Throws PatchError on the first that does not fit. */
export function applyPatch<T>(doc: T, ops: readonly PatchOp[]): T {
  const copy = structuredClone(doc);
  for (const op of ops) {
    switch (op.op) {
      case 'add':
        put(copy, op.path, structuredClone(op.value), false);
        break;
      case 'replace':
        put(copy, op.path, structuredClone(op.value), true);
        break;
      case 'remove':
        take(copy, op.path);
        break;
      case 'move':
        put(copy, op.path, take(copy, op.from), false);
        break;
    }
  }
  return copy;
}
