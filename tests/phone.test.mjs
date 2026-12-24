/* How a table row is restacked on a phone (artifact/phone.js), on made-up rows. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('../artifact/phone.js');
const c = (text, control = false, lines = false) => ({ text, control, lines });

test('a meeting row: the time, then the person, the facts, the brief button', () => {
  assert.deepEqual(P.planOf(['Time (CT)', 'Person', 'Campaign', 'CRM owner', 'Where', 'Brief'], [c('11:00 AM'), c('Dana ReedNorth Co', true, true), c('B2B', false, false), c('Mack'), c('Online'), c('Meeting brief', true)]),
    ['time', 'head', 'short', 'short', 'short', 'act']);
});
test('a work row: a number is dropped, the person leads, long words run full width, an empty cell goes', () => {
  assert.deepEqual(P.planOf(['#', 'Person', 'What we owe', 'Since', 'Score', 'Do it'], [c('1'), c('Dana Reed', true), c('Reply on LinkedIn They wrote today, we have not answered', false, true), c('Today'), c('—'), c('Reply', true)]),
    ['hide', 'head', 'long', 'short', 'none', 'act']);
});
test('a box to tick stands beside the name', () => {
  assert.deepEqual(P.planOf(['Done', 'Priority', 'Person', 'What is next'], [{ text: '', control: true, lines: false, tick: true }, c('Urgent'), c('Dana Reed', true), c('We owe Dana two times for a call next week', false, true)]),
    ['tick', 'short', 'head', 'long']);
});
test('a detail row is one block, and a table with no person column still has a lead', () => {
  assert.deepEqual(P.planOf(['Person', 'Priority', 'Next'], [c('anything', true, true)]), ['wide']);
  assert.deepEqual(P.planOf(['Stage', 'Deals', 'Amount'], [c('Discovery'), c('4', true), c('$1,000')]), ['head', 'short', 'short']);
});
test('a column says its name where the words do not', () => {
  assert.deepEqual([P.labelOf('Since', 'short'), P.labelOf('What we owe', 'long'), P.labelOf('Latest conversation', 'long'), P.labelOf('Person', 'head'), P.labelOf('Do it', 'act')], ['Since', '', 'Latest conversation', '', '']);
});
