/**
 * Extra native tools: the parts of the official ClickUp MCP that neither the
 * wrapped upstream server nor the read-only native tools cover.
 *
 *   task_relations   dependencies, links, extra lists, re-parenting, merge
 *   custom_fields    list a list's fields, set or clear a task's value
 *   comment_threads  threaded replies, edit / resolve / delete, list comments
 *   time_in_status   how long tasks spent in each status (one or many)
 *   chat             channels, messages, replies; send and reply
 *   bulk_tasks       create or update many tasks in one call
 *   get_current_user who the token acts as, their timezone and current time
 *
 * Unlike the four read-only native tools, several of these write. They are
 * built the same way, though: definitions and pure renderers here, and every
 * request goes through the one origin-pinned helper in index.mjs, which is
 * handed in as `request(method, path, { body, v3 })`. Nothing in this file can
 * pick a host.
 *
 * These follow ENABLED_TOOLS / DISABLED_TOOLS (see isExtraEnabled), so an
 * existing install with its own allowlist does not grow write tools on update.
 */

const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};
const ADDITIVE = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: true,
};
const DESTRUCTIVE = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: true,
};

const str = (description) => ({ type: 'string', description });
const strArray = (description) => ({
  type: 'array',
  items: { type: 'string' },
  description,
});

export const EXTRA_TOOLS = [
  {
    name: 'task_relations',
    description:
      'Change how a task relates to other tasks and lists. Actions:\n' +
      '- add_dependency / remove_dependency: taskId + otherTaskId. With ' +
      'direction "waiting_on" (default) taskId waits on otherTaskId; with ' +
      '"blocking" taskId blocks otherTaskId.\n' +
      '- add_link / remove_link: link or unlink taskId and otherTaskId.\n' +
      '- add_to_list / remove_from_list: put taskId in an EXTRA list (listId) ' +
      'or take it out (needs "Tasks in Multiple Lists"; its home list is ' +
      'changed with manage_task move instead).\n' +
      '- set_parent: make taskId a subtask of otherTaskId (same list only).\n' +
      '- merge: merge every task in sourceTaskIds INTO taskId. The sources are ' +
      'deleted; this cannot be undone.',
    annotations: { title: 'Dependencies, links, lists, parent, merge', ...DESTRUCTIVE },
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: [
            'add_dependency',
            'remove_dependency',
            'add_link',
            'remove_link',
            'add_to_list',
            'remove_from_list',
            'set_parent',
            'merge',
          ],
        },
        taskId: str('REQUIRED: the task acted on (for merge, the one kept), e.g. "86capt3b". Not a doc id like "2kxuzqnn-872".'),
        otherTaskId: str('The other task, for dependency, link and set_parent.'),
        direction: {
          type: 'string',
          enum: ['waiting_on', 'blocking'],
          description: 'Dependency direction from taskId (default waiting_on).',
        },
        listId: str('The extra list, for add_to_list / remove_from_list.'),
        sourceTaskIds: strArray('For merge: tasks merged into taskId and removed.'),
      },
      required: ['action', 'taskId'],
    },
  },
  {
    name: 'custom_fields',
    description:
      'Custom fields. Actions:\n' +
      '- list: the fields available on listId (id, name, type, options).\n' +
      '- set: set fieldId on taskId to value. Drop-down and label values may ' +
      'be given by option NAME; they are resolved to ids. Dates take ISO or ' +
      'milliseconds; users take user ids; numbers and text as is.\n' +
      '- remove: clear fieldId on taskId.\n' +
      'get_task shows a task\'s current values.',
    annotations: { title: 'List, set or clear custom fields', ...DESTRUCTIVE },
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'set', 'remove'] },
        listId: str('For list: the list whose fields to show.'),
        taskId: str('For set / remove: the task.'),
        fieldId: str('For set / remove: the field id (from list or get_task).'),
        value: {
          description: 'For set: the new value (string, number, boolean or array).',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'comment_threads',
    description:
      'Comments beyond reading and adding them on a task (task_comments). ' +
      'Actions:\n' +
      '- replies: the threaded replies under commentId.\n' +
      '- reply: reply to commentId with text.\n' +
      '- update: change the text of commentId and/or mark it resolved.\n' +
      '- delete: delete commentId (cannot be undone).\n' +
      '- list_comments: comments posted on a LIST (listId), not on a task.',
    annotations: { title: 'Threads, edit, resolve or delete comments', ...DESTRUCTIVE },
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['replies', 'reply', 'update', 'delete', 'list_comments'],
        },
        commentId: str('The comment, for replies / reply / update / delete.'),
        listId: str('For list_comments: the list.'),
        text: str('For reply / update: the comment text (plain text).'),
        resolved: {
          type: 'boolean',
          description: 'For update: mark the comment resolved (true) or open.',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'time_in_status',
    description:
      'How long one or more tasks have spent in each status, and the status ' +
      'each is in now (READ-ONLY). Pass up to 100 task ids.',
    annotations: { title: 'Time in status', ...READ_ONLY },
    inputSchema: {
      type: 'object',
      properties: {
        taskIds: strArray('REQUIRED: one or more task ids, e.g. "86capt3b" (not doc ids like "2kxuzqnn-872").'),
      },
      required: ['taskIds'],
    },
  },
  {
    name: 'chat',
    description:
      'ClickUp Chat. Actions:\n' +
      '- channels: list the chat channels you can see.\n' +
      '- messages: the latest messages in channelId (limit, default 20).\n' +
      '- replies: the replies under messageId.\n' +
      '- send: post text (markdown) in channelId. Everyone in it sees it.\n' +
      '- reply: reply to messageId with text.\n' +
      'Messages are posted as the token\'s owner; there is no undo here.',
    annotations: { title: 'Read and send chat messages', ...ADDITIVE },
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['channels', 'messages', 'replies', 'send', 'reply'],
        },
        channelId: str('For messages / send: the channel.'),
        messageId: str('For replies / reply: the message.'),
        text: str('For send / reply: the message, markdown allowed.'),
        limit: { type: 'number', description: 'How many to return (default 20, max 100).' },
      },
      required: ['action'],
    },
  },
  {
    name: 'bulk_tasks',
    description:
      'Create or update many tasks in ONE call (up to 50), one request each, ' +
      'paced for the rate limit. Actions:\n' +
      '- create: tasks go into listId. Each item: name (required), ' +
      'markdown_description, status, priority (1 urgent..4 low), assignees ' +
      '(user ids), tags, due_date / start_date (ISO or ms), parent (task id, ' +
      'to create subtasks).\n' +
      '- update: each item has taskId plus the fields to change (name, ' +
      'markdown_description, status, priority, due_date, start_date, parent). ' +
      'markdown_description REPLACES the description.\n' +
      'Reports each item\'s result; one failure does not stop the rest.',
    annotations: { title: 'Create or update many tasks', ...DESTRUCTIVE },
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'update'] },
        listId: str('For create: the list the tasks go into.'),
        tasks: {
          type: 'array',
          items: { type: 'object' },
          description: 'REQUIRED: the tasks, as described above.',
        },
      },
      required: ['action', 'tasks'],
    },
  },
  {
    name: 'get_current_user',
    description:
      'Who the ClickUp token acts as: user id, name, email, timezone, and the ' +
      'current date and time in that timezone (READ-ONLY). Call it before ' +
      'turning "today", "tomorrow" or "this week" into a date.',
    annotations: { title: 'Current user and time', ...READ_ONLY },
    inputSchema: { type: 'object', properties: {}, required: [] },
  },
];

export const EXTRA_TOOL_NAMES = new Set(EXTRA_TOOLS.map((t) => t.name));

const csv = (value) =>
  new Set(
    String(value || '')
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean),
  );

// Unset ENABLED_TOOLS means "this server's defaults", which include the extras;
// a hand-written ENABLED_TOOLS includes only what it names.
export function isExtraEnabled(name, env = process.env) {
  const enabled = csv(env.ENABLED_TOOLS);
  if (enabled.size) return enabled.has(name);
  return !csv(env.DISABLED_TOOLS).has(name);
}

// ── Helpers ────────────────────────────────────────────────────────────────

const need = (args, key) => {
  const value = args?.[key];
  if (value === undefined || value === null || String(value).trim() === '') {
    throw new Error(`${key} is required for this action`);
  }
  return String(value).trim();
};

const enc = encodeURIComponent;

export function toMillis(value) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'number') return value;
  const s = String(value).trim();
  if (/^\d{10,}$/.test(s)) return Number(s);
  const ms = Date.parse(s);
  if (Number.isNaN(ms)) throw new Error(`not a date: ${value}`);
  return ms;
}

const fmtDuration = (minutes) => {
  const m = Math.round(Number(minutes) || 0);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const rest = m % 60;
  return [d && `${d}d`, h && `${h}h`, `${rest}m`].filter(Boolean).join(' ');
};

const firstLine = (text, max = 200) => {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

const stamp = (ms) => {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return '';
  return new Date(n).toISOString().slice(0, 16).replace('T', ' ');
};

// Resolve a drop-down or labels value given by option name to option ids.
export function resolveFieldValue(field, value) {
  const type = field?.type;
  const options = field?.type_config?.options || [];
  const byName = (v) => {
    if (typeof v === 'number' && type === 'drop_down') return v;
    const s = String(v).trim();
    const hit = options.find(
      (o) => o.id === s || String(o.name ?? o.label ?? '').toLowerCase() === s.toLowerCase(),
    );
    if (!hit) {
      const names = options.map((o) => o.name ?? o.label).join(', ');
      throw new Error(`"${s}" is not an option of "${field.name}". Options: ${names}`);
    }
    return hit.id;
  };
  if (type === 'drop_down') return byName(value);
  if (type === 'labels') {
    const list = Array.isArray(value) ? value : String(value).split(',');
    return list.map(byName);
  }
  if (type === 'date') return toMillis(value);
  if (type === 'users' || type === 'tasks') {
    const list = Array.isArray(value) ? value : String(value).split(',');
    return { add: list.map((v) => (type === 'users' ? Number(v) : String(v).trim())) };
  }
  return value;
}

export function renderFields(fields) {
  if (!fields?.length) return '(no custom fields on this list)';
  return fields
    .map((f) => {
      const opts = (f.type_config?.options || [])
        .map((o) => `${o.name ?? o.label} [${o.id}]`)
        .join(', ');
      return `${f.id}  ${f.name}  (${f.type})${f.required ? '  required' : ''}` +
        (opts ? `\n    options: ${opts}` : '');
    })
    .join('\n');
}

export function renderTimeInStatus(id, data) {
  const current = data?.current_status;
  const history = data?.status_history || [];
  const lines = history.map(
    (s) => `  ${s.status}: ${fmtDuration(s.total_time?.by_minute)}`,
  );
  return (
    `${id}: now ${current?.status ?? '?'} for ${fmtDuration(current?.total_time?.by_minute)}` +
    (lines.length ? `\n${lines.join('\n')}` : '')
  );
}

const TASK_FIELDS = [
  'name',
  'markdown_description',
  'description',
  'status',
  'priority',
  'assignees',
  'tags',
  'parent',
  'time_estimate',
];

export function taskBody(item, { forUpdate = false } = {}) {
  const body = {};
  for (const key of TASK_FIELDS) {
    if (item[key] !== undefined) body[key] = item[key];
  }
  // markdown_content is what v2 actually reads as markdown on both verbs.
  if (body.markdown_description !== undefined) {
    body.markdown_content = body.markdown_description;
    delete body.markdown_description;
  }
  for (const key of ['due_date', 'start_date']) {
    const raw = item[key] ?? item[key.replace('_d', 'D')];
    if (raw !== undefined) body[key] = toMillis(raw);
  }
  if (body.priority !== undefined) body.priority = Number(body.priority);
  if (forUpdate && Array.isArray(body.assignees)) {
    body.assignees = { add: body.assignees.map(Number) };
  }
  if (forUpdate) delete body.tags; // v2 update ignores tags; use operate_tags
  return body;
}

// ── Handlers ───────────────────────────────────────────────────────────────

export function makeExtraHandlers({ request, pause, teamId }) {
  const team = enc(String(teamId || '').trim());

  async function taskRelations(args) {
    const action = need(args, 'action');
    const taskId = need(args, 'taskId');
    const t = enc(taskId);
    switch (action) {
      case 'add_dependency':
      case 'remove_dependency': {
        const other = need(args, 'otherTaskId');
        const key = args.direction === 'blocking' ? 'dependency_of' : 'depends_on';
        if (action === 'add_dependency') {
          await request('POST', `/task/${t}/dependency`, { body: { [key]: other } });
        } else {
          await request('DELETE', `/task/${t}/dependency?${key}=${enc(other)}`);
        }
        const verb = key === 'depends_on' ? 'waits on' : 'blocks';
        return `${action === 'add_dependency' ? 'Added' : 'Removed'}: ${taskId} ${verb} ${other}.`;
      }
      case 'add_link':
      case 'remove_link': {
        const other = need(args, 'otherTaskId');
        await request(action === 'add_link' ? 'POST' : 'DELETE', `/task/${t}/link/${enc(other)}`);
        return `${action === 'add_link' ? 'Linked' : 'Unlinked'} ${taskId} and ${other}.`;
      }
      case 'add_to_list':
      case 'remove_from_list': {
        const listId = need(args, 'listId');
        await request(
          action === 'add_to_list' ? 'POST' : 'DELETE',
          `/list/${enc(listId)}/task/${t}`,
        );
        return `${action === 'add_to_list' ? 'Added' : 'Removed'} ${taskId} ${action === 'add_to_list' ? 'to' : 'from'} list ${listId}.`;
      }
      case 'set_parent': {
        const other = need(args, 'otherTaskId');
        const res = await request('PUT', `/task/${t}`, { body: { parent: other } });
        if (res?.parent && res.parent !== other) {
          throw new Error(`ClickUp kept parent ${res.parent}; the new parent must be in the same list`);
        }
        return `${taskId} is now a subtask of ${other}.`;
      }
      case 'merge': {
        const sources = Array.isArray(args.sourceTaskIds)
          ? args.sourceTaskIds.map(String).filter(Boolean)
          : [];
        if (!sources.length) throw new Error('sourceTaskIds is required for merge');
        await request('POST', `/task/${t}/merge`, { body: { source_task_ids: sources } });
        return `Merged ${sources.join(', ')} into ${taskId}.`;
      }
      default:
        throw new Error(`unknown action ${action}`);
    }
  }

  async function customFields(args) {
    const action = need(args, 'action');
    if (action === 'list') {
      const listId = need(args, 'listId');
      const data = await request('GET', `/list/${enc(listId)}/field`);
      return `Custom fields on list ${listId}:\n${renderFields(data?.fields)}`;
    }
    const taskId = need(args, 'taskId');
    const fieldId = need(args, 'fieldId');
    if (action === 'remove') {
      await request('DELETE', `/task/${enc(taskId)}/field/${enc(fieldId)}`);
      return `Cleared field ${fieldId} on ${taskId}.`;
    }
    if (action !== 'set') throw new Error(`unknown action ${action}`);
    if (args.value === undefined) throw new Error('value is required for set');
    const task = await request('GET', `/task/${enc(taskId)}`);
    const field = (task?.custom_fields || []).find((f) => f.id === fieldId);
    if (!field) throw new Error(`field ${fieldId} is not on task ${taskId}'s list`);
    await pause();
    const value = resolveFieldValue(field, args.value);
    await request('POST', `/task/${enc(taskId)}/field/${enc(fieldId)}`, { body: { value } });
    return `Set "${field.name}" on ${taskId} to ${JSON.stringify(args.value)}.`;
  }

  async function commentThreads(args) {
    const action = need(args, 'action');
    if (action === 'list_comments') {
      const listId = need(args, 'listId');
      const data = await request('GET', `/list/${enc(listId)}/comment`);
      const rows = (data?.comments || []).map(
        (c) => `${stamp(c.date)}  ${c.user?.username ?? '?'}  [${c.id}]  ${firstLine(c.comment_text)}`,
      );
      return `${rows.length} comment(s) on list ${listId}\n${rows.join('\n')}`;
    }
    const commentId = need(args, 'commentId');
    const c = enc(commentId);
    switch (action) {
      case 'replies': {
        const data = await request('GET', `/comment/${c}/reply`);
        const rows = (data?.comments || []).map(
          (r) => `${stamp(r.date)}  ${r.user?.username ?? '?'}  [${r.id}]  ${firstLine(r.comment_text, 400)}`,
        );
        return `${rows.length} repl${rows.length === 1 ? 'y' : 'ies'} to ${commentId}\n${rows.join('\n')}`;
      }
      case 'reply': {
        const text = need(args, 'text');
        const res = await request('POST', `/comment/${c}/reply`, {
          body: { comment_text: text, notify_all: false },
        });
        return `Replied to ${commentId}${res?.id ? ` (reply ${res.id})` : ''}.`;
      }
      case 'update': {
        const body = {};
        if (args.text !== undefined) body.comment_text = String(args.text);
        if (args.resolved !== undefined) body.resolved = Boolean(args.resolved);
        if (!Object.keys(body).length) throw new Error('give text and/or resolved');
        await request('PUT', `/comment/${c}`, { body });
        return `Updated comment ${commentId}.`;
      }
      case 'delete':
        await request('DELETE', `/comment/${c}`);
        return `Deleted comment ${commentId}.`;
      default:
        throw new Error(`unknown action ${action}`);
    }
  }

  async function timeInStatus(args) {
    const ids = (Array.isArray(args?.taskIds) ? args.taskIds : [args?.taskIds])
      .map((v) => String(v ?? '').trim())
      .filter(Boolean);
    if (!ids.length) throw new Error('taskIds is required');
    if (ids.length > 100) throw new Error('at most 100 task ids');
    if (ids.length === 1) {
      const data = await request('GET', `/task/${enc(ids[0])}/time_in_status`);
      return renderTimeInStatus(ids[0], data);
    }
    const query = ids.map((id) => `task_ids=${enc(id)}`).join('&');
    const data = await request('GET', `/task/bulk_time_in_status/task_ids?${query}`);
    if (!data || !Object.keys(data).length) {
      throw new Error(
        'ClickUp returned no time-in-status data. It needs the "Total time in ' +
          'Status" ClickApp, which is not on the Free plan.',
      );
    }
    return ids
      .map((id) => (data?.[id] ? renderTimeInStatus(id, data[id]) : `${id}: (not returned)`))
      .join('\n');
  }

  const chatBase = `/workspaces/${team}/chat`;

  const renderMessage = (m) =>
    `${stamp(m.date)}  ${m.user_id ?? '?'}  [${m.id}]` +
    `${m.replies_count ? `  (${m.replies_count} repl${m.replies_count === 1 ? 'y' : 'ies'})` : ''}` +
    `  ${firstLine(m.content, 400)}`;

  async function chat(args) {
    const action = need(args, 'action');
    const limit = Math.max(1, Math.min(100, Number(args?.limit) || 20));
    switch (action) {
      case 'channels': {
        const data = await request('GET', `${chatBase}/channels?limit=${limit < 50 ? 50 : limit}`, { v3: true });
        const rows = (data?.data || []).map(
          (ch) => `${ch.id}  ${ch.name || '(direct message)'}  (${ch.type ?? ch.visibility ?? 'channel'})`,
        );
        return `${rows.length} channel(s)\n${rows.join('\n')}`;
      }
      case 'messages': {
        const ch = need(args, 'channelId');
        const data = await request('GET', `${chatBase}/channels/${enc(ch)}/messages?limit=${limit}`, { v3: true });
        const rows = (data?.data || []).map(renderMessage);
        return `${rows.length} message(s) in ${ch}, newest first\n${rows.join('\n')}`;
      }
      case 'replies': {
        const msg = need(args, 'messageId');
        const data = await request('GET', `${chatBase}/messages/${enc(msg)}/replies?limit=${limit}`, { v3: true });
        const rows = (data?.data || []).map(renderMessage);
        return `${rows.length} repl${rows.length === 1 ? 'y' : 'ies'} to ${msg}\n${rows.join('\n')}`;
      }
      case 'send':
      case 'reply': {
        const text = need(args, 'text');
        const body = { type: 'message', content: text, content_format: 'text/md' };
        const path = action === 'send'
          ? `${chatBase}/channels/${enc(need(args, 'channelId'))}/messages`
          : `${chatBase}/messages/${enc(need(args, 'messageId'))}/replies`;
        const res = await request('POST', path, { body, v3: true });
        return `${action === 'send' ? 'Sent' : 'Replied'}${res?.id ? ` (message ${res.id})` : ''}.`;
      }
      default:
        throw new Error(`unknown action ${action}`);
    }
  }

  async function bulkTasks(args) {
    const action = need(args, 'action');
    const items = Array.isArray(args?.tasks) ? args.tasks : [];
    if (!items.length) throw new Error('tasks is required');
    if (items.length > 50) throw new Error('at most 50 tasks per call');
    const listId = action === 'create' ? need(args, 'listId') : null;
    const out = [];
    let ok = 0;
    for (let i = 0; i < items.length; i++) {
      if (i) await pause();
      const item = items[i] && typeof items[i] === 'object' ? items[i] : {};
      try {
        if (action === 'create') {
          if (!item.name) throw new Error('name is required');
          const res = await request('POST', `/list/${enc(listId)}/task`, { body: taskBody(item) });
          out.push(`${i + 1}. created ${res?.id}  ${item.name}`);
        } else if (action === 'update') {
          const id = String(item.taskId ?? item.task_id ?? item.id ?? '').trim();
          if (!id) throw new Error('taskId is required');
          await request('PUT', `/task/${enc(id)}`, { body: taskBody(item, { forUpdate: true }) });
          out.push(`${i + 1}. updated ${id}`);
        } else {
          throw new Error(`unknown action ${action}`);
        }
        ok++;
      } catch (err) {
        out.push(`${i + 1}. FAILED ${item.name ?? item.taskId ?? ''}: ${err.message}`);
      }
    }
    return `${ok}/${items.length} ${action === 'create' ? 'created' : 'updated'}.\n${out.join('\n')}`;
  }

  async function getCurrentUser() {
    const { user } = (await request('GET', '/user')) || {};
    const tz = user?.timezone || 'UTC';
    let now;
    try {
      now = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        dateStyle: 'full',
        timeStyle: 'short',
      }).format(new Date());
    } catch {
      now = new Date().toISOString();
    }
    return (
      `User ${user?.id}: ${user?.username ?? '?'}${user?.email ? ` <${user.email}>` : ''}\n` +
      `Timezone: ${tz}\nNow there: ${now}`
    );
  }

  return {
    task_relations: taskRelations,
    custom_fields: customFields,
    comment_threads: commentThreads,
    time_in_status: timeInStatus,
    chat,
    bulk_tasks: bulkTasks,
    get_current_user: getCurrentUser,
  };
}
