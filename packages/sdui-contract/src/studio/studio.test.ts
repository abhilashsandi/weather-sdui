import { describe, expect, it } from 'vitest';
import { COMPONENT_TYPES } from '../catalog.js';
import { missingState, ScreenTemplate } from '../screen.js';
import { addElement, moveElement, moveInto, outline, placesFor, removeElement, setProp } from './edit-layout.js';
import { examples } from './examples.js';
import { propFields } from './prop-fields.js';

describe('addElement', () => {
  const blank = { screenId: 'weather.test', rev: 'test-1', maxAgeSec: 60, spec: { root: 'page', elements: { page: { type: 'Stack', props: {}, children: ['text'] }, text: { type: 'Text', props: { text: 'Hello' } } } } };
  /** The new layout; fails the test when there is none. */
  const added = (template: unknown, type: (typeof COMPONENT_TYPES)[number]) => {
    const result = addElement(template, type);
    if ('problem' in result) throw new Error(result.problem);
    return result;
  };

  it.each(COMPONENT_TYPES)('adds a %s that passes the contract as it is, last on the page', (type) => {
    const { template, id } = added(blank, type);
    const checked = ScreenTemplate.parse(template);
    expect(checked.spec.elements.page!.children).toEqual(['text', id]);
    expect(checked.spec.elements[id]!.type).toBe(type);
    expect(missingState(checked.spec)).toEqual([]);
  });

  it('gives each one its own id and its own place in state, and leaves the layout it was given alone', () => {
    const first = added(blank, 'TextField');
    const second = added(first.template, 'TextField');
    expect([first.id, second.id, added(blank, 'Text').id]).toEqual(['text-field', 'text-field-2', 'text-2']);
    const { spec } = ScreenTemplate.parse(second.template);
    expect(spec.state).toEqual({ added: { 'text-field': '', 'text-field-2': '' } });
    expect(spec.elements['text-field-2']!.props.value).toEqual({ $bindState: '/added/text-field-2' });
    expect(blank.spec.elements.page.children).toEqual(['text']);
  });

  it('says why when there is nothing to add to', () => {
    expect(addElement([], 'Text')).toEqual({ problem: expect.stringContaining('"spec"') });
    expect(addElement({ spec: { root: 'gone', elements: {} } }, 'Text')).toEqual({ problem: expect.stringContaining('"root"') });
    expect(addElement({ spec: { root: 'a', elements: { a: { type: 'Text', props: {} } } } }, 'Text')).toEqual({ problem: expect.stringContaining('cannot hold') });
  });
});

describe('moving, removing and changing elements', () => {
  const page = {
    screenId: 'weather.test',
    rev: 'test-1',
    maxAgeSec: 60,
    spec: {
      root: 'page',
      elements: {
        page: { type: 'Stack', props: {}, children: ['title', 'cards', 'end'] },
        title: { type: 'Heading', props: { text: 'Title' } },
        cards: { type: 'Grid', props: {}, children: ['card'] },
        card: { type: 'Stat', props: { label: 'Wind', value: '5 mph' } },
        end: { type: 'Text', props: { text: 'End' } },
      },
    },
  };
  /** The page as "depth id" lines; parsed first, so every result must pass the contract. */
  const shape = (template: unknown) => {
    const result = outline(ScreenTemplate.parse(template));
    return 'rows' in result ? result.rows.map((row) => `${row.depth} ${row.id}`) : result.problem;
  };

  it('outlines the page in the order it is drawn', () => {
    expect(shape(page)).toEqual(['0 page', '1 title', '1 cards', '2 card', '1 end']);
    // A layout being typed may name an element that is not there, or hold itself.
    const typing = { spec: { root: 'a', elements: { a: { type: 'Stack', props: {}, children: ['gone', 'a'] } } } };
    expect(outline(typing)).toMatchObject({ rows: [{ id: 'a', holds: true }] });
    expect(outline({})).toEqual({ problem: expect.any(String) });
  });

  it('moves one place up or down, and stops at the ends', () => {
    expect(shape(moveElement(page, 'end', -1))).toEqual(['0 page', '1 title', '1 end', '1 cards', '2 card']);
    expect(shape(moveElement(page, 'title', 1))).toEqual(['0 page', '1 cards', '2 card', '1 title', '1 end']);
    expect(moveElement(page, 'title', -1)).toBe(page);
    expect(moveElement(page, 'page', 1)).toBe(page);
  });

  it('moves into another container and out again, never into itself', () => {
    expect(placesFor(page, 'end')).toEqual(['cards']);
    expect(shape(moveInto(page, 'end', 'cards'))).toEqual(['0 page', '1 title', '1 cards', '2 card', '2 end']);
    expect(shape(moveInto(page, 'card', 'page'))).toEqual(['0 page', '1 title', '1 cards', '1 end', '1 card']);
    expect(placesFor(page, 'cards')).toEqual([]);
    expect(moveInto(page, 'cards', 'cards')).toBe(page);
  });

  it('removes an element with everything under it, and the place it had in state', () => {
    expect(shape(removeElement(page, 'cards'))).toEqual(['0 page', '1 title', '1 end']);
    expect(removeElement(page, 'page')).toBe(page);
    const added = addElement(page, 'TextField');
    if ('problem' in added) throw new Error(added.problem);
    const removed = ScreenTemplate.parse(removeElement(added.template, added.id));
    expect(removed.spec.elements).toEqual(page.spec.elements);
    expect(removed.spec.state).toEqual({});
  });

  it('sets a prop, or leaves it out', () => {
    const titled = setProp(page, 'title', 'subtitle', 'Below');
    expect(ScreenTemplate.parse(titled).spec.elements.title!.props).toEqual({ text: 'Title', subtitle: 'Below' });
    expect(ScreenTemplate.parse(setProp(titled, 'title', 'subtitle', undefined)).spec.elements.title!.props).toEqual({ text: 'Title' });
  });
});

describe('propFields', () => {
  it('reads the fields of a form from the contract', () => {
    expect(propFields('Text')).toEqual([
      { name: 'text', about: 'The words to show.', kind: 'text', options: [], maxLength: 200, optional: false, binding: '$state' },
      { name: 'tone', about: 'The colour of the text.', kind: 'choice', options: ['default', 'muted', 'success', 'warning', 'danger', 'info'], optional: true },
    ]);
    const field = (type: 'TextField' | 'Choice' | 'HourlyChart', name: string) => propFields(type).find((item) => item.name === name);
    expect(field('TextField', 'value')).toMatchObject({ kind: 'text', binding: '$bindState' });
    expect(field('TextField', 'maxLength')).toMatchObject({ kind: 'number', optional: true });
    expect(field('Choice', 'options')).toMatchObject({ kind: 'list', binding: '$state' });
    expect(field('HourlyChart', 'hours')).toMatchObject({ kind: 'list', binding: '$state' });
  });

  it.each(COMPONENT_TYPES)('knows every prop the %s example sets', (type) => {
    expect(propFields(type).map((item) => item.name)).toEqual(expect.arrayContaining(Object.keys(examples[type].props)));
  });
});
