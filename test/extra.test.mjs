import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  EXTRA_TOOLS,
  isExtraEnabled,
  makeExtraHandlers,
  resolveFieldValue,
  taskBody,
  toMillis,
} from '../src/extra.mjs';
import { NATIVE_TOOLS, normaliseArgs } from '../src/tools.mjs';

const HINTS = ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint'];

test('extra tools declare a schema and all four hints, and do not clash', () => {
  const native = new Set(NATIVE_TOOLS.map((t) => t.name));
  for (const tool of EXTRA_TOOLS) {
    assert.ok(!native.has(tool.name), `${tool.name} is unique`);
    assert.equal(tool.inputSchema.type, 'object');
    for (const hint of HINTS) assert.equal(typeof tool.annotations[hint], 'boolean');
    for (const r of tool.inputSchema.required) assert.ok(r in tool.inputSchema.properties);
  }
});

test('extras follow ENABLED_TOOLS and DISABLED_TOOLS', () => {
  assert.equal(isExtraEnabled('chat', {}), true);
  assert.equal(isExtraEnabled('chat', { DISABLED_TOOLS: 'chat,x' }), false);
  assert.equal(isExtraEnabled('chat', { ENABLED_TOOLS: 'search_tasks' }), false);
  assert.equal(isExtraEnabled('chat', { ENABLED_TOOLS: 'search_tasks,chat' }), true);
});

test('drop-down and label values resolve by option name', () => {
  const field = {
    name: 'Stage',
    type: 'drop_down',
    type_config: { options: [{ id: 'a1', name: 'Build' }, { id: 'b2', name: 'Ship' }] },
  };
  assert.equal(resolveFieldValue(field, 'ship'), 'b2');
  assert.equal(resolveFieldValue(field, 'a1'), 'a1');
  assert.throws(() => resolveFieldValue(field, 'nope'), /Options: Build, Ship/);
  const labels = { ...field, type: 'labels', type_config: { options: [{ id: 'x', label: 'Red' }] } };
  assert.deepEqual(resolveFieldValue(labels, 'Red'), ['x']);
});

test('task bodies convert dates, markdown and update-only shapes', () => {
  const body = taskBody({ name: 'A', markdown_description: '# hi', dueDate: '2026-01-02T00:00:00Z' });
  assert.equal(body.markdown_content, '# hi');
  assert.equal(body.due_date, Date.parse('2026-01-02T00:00:00Z'));
  const upd = taskBody({ assignees: ['5'], tags: ['x'] }, { forUpdate: true });
  assert.deepEqual(upd.assignees, { add: [5] });
  assert.equal(upd.tags, undefined);
  assert.equal(toMillis('1767312000000'), 1767312000000);
});

test('handlers send the documented verbs and paths', async () => {
  const calls = [];
  const h = makeExtraHandlers({
    request: async (method, path, opts = {}) => {
      calls.push([method, path, opts.body, Boolean(opts.v3)]);
      return path.includes('time_in_status') ? { a: {}, b: {} } : {};
    },
    pause: async () => {},
    teamId: '99',
  });
  await h.task_relations({ action: 'add_dependency', taskId: 'a', otherTaskId: 'b', direction: 'blocking' });
  await h.task_relations({ action: 'remove_link', taskId: 'a', otherTaskId: 'b' });
  await h.task_relations({ action: 'merge', taskId: 'a', sourceTaskIds: ['b', 'c'] });
  await h.chat({ action: 'send', channelId: 'ch', text: 'hi' });
  await h.time_in_status({ taskIds: ['a', 'b'] });
  assert.deepEqual(calls, [
    ['POST', '/task/a/dependency', { dependency_of: 'b' }, false],
    ['DELETE', '/task/a/link/b', undefined, false],
    ['POST', '/task/a/merge', { source_task_ids: ['b', 'c'] }, false],
    ['POST', '/workspaces/99/chat/channels/ch/messages', { type: 'message', content: 'hi', content_format: 'text/md' }, true],
    ['GET', '/task/bulk_time_in_status/task_ids?task_ids=a&task_ids=b', undefined, false],
  ]);
});

test('extra tool arguments are normalised like the native ones', () => {
  const { args } = normaliseArgs('task_relations', { task_id: 'a', depends_on: 'b', action: 'add_dependency' });
  assert.deepEqual(args, { taskId: 'a', otherTaskId: 'b', action: 'add_dependency' });
  const bulk = normaliseArgs('bulk_tasks', { action: 'create', tasks: '[{"name":"x"}]' });
  assert.deepEqual(bulk.args.tasks, [{ name: 'x' }]);
});
