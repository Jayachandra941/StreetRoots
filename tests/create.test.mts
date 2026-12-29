import assert from 'node:assert/strict';
import test from 'node:test';
import { descriptionLimit, newDraft, validateDraft } from '../src/features/create/draft.ts';
import { dragSplit } from '../src/utils/compare.ts';

test('preview requires meaningful text and an after photo', () => {
  const draft = newDraft('north');
  assert.ok(validateDraft({ ...draft, description: '   ', after: 'local' }));
  assert.ok(validateDraft({ ...draft, description: 'New tree', before: 'local' }));
  assert.equal(validateDraft({ ...draft, description: 'New tree', after: 'local' }), undefined);
});

test('preview rejects duplicate photo URIs and oversized descriptions', () => {
  const draft = { ...newDraft('north'), after: 'file:two', description: 'x'.repeat(descriptionLimit) };
  assert.ok(validateDraft({ ...draft, before: draft.after }));
  assert.ok(validateDraft({ ...draft, description: draft.description + 'x' }));
  assert.equal(validateDraft({ ...draft, before: 'file:one' }), undefined);
});

test('comparison uses measured width, clamps both edges and handles initial layout', () => {
  assert.equal(dragSplit(0.5, 50, 200), 0.75);
  assert.equal(dragSplit(0.5, 50, 400), 0.625);
  assert.equal(dragSplit(0.2, -200, 200), 0);
  assert.equal(dragSplit(0.9, 200, 200), 1);
  assert.equal(dragSplit(0.4, -50, 0), 0.4);
});
