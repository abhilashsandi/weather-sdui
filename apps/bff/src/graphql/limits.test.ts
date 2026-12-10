import { buildSchema, parse, validate } from 'graphql';
import { describe, expect, it } from 'vitest';
import { depthLimit } from './limits.js';

const schema = buildSchema('type Query { node: Node } type Node { id: ID, next: Node }');
const query = (depth: number) => `{ node ${'{ next '.repeat(depth - 1)}{ id }${' }'.repeat(depth - 1)} }`;
const errors = (source: string) => validate(schema, parse(source), [depthLimit(4)]).map((error) => error.message);

describe('depthLimit', () => {
  it('allows queries up to the limit and refuses deeper ones', () => {
    expect(errors(query(3))).toEqual([]);
    expect(errors(query(4))).toEqual(['This query is 5 levels deep; the limit is 4.']);
  });

  it('counts fields inside fragments, and survives fragments that refer to themselves', () => {
    const deep = `{ node { ...a } } fragment a on Node { next { next { next { id } } } }`;
    expect(errors(deep)).toHaveLength(1);
    expect(() => validate(schema, parse('{ node { ...a } } fragment a on Node { next { ...a } }'), [depthLimit(4)])).not.toThrow();
  });
});
