/**
 * Tool definitions: what this server exposes, how it is described, and how
 * loosely spelled arguments are read.
 *
 * Kept out of index.mjs so the shape of the tool surface can be asserted
 * without starting a server (see test/tools.test.mjs).
 */

import { EXTRA_TOOLS } from './extra.mjs';

// ── Id formats ─────────────────────────────────────────────────────────────
//
// Docs, doc pages and chat channels share one id shape: a lowercase workspace
// prefix that contains a digit, a dash, and a number ("2kxuzqnn-872"). Task
// ids never look like that: they are bare ("86capt3b") or carry an uppercase,
// letters-only custom prefix ("DEV-123"). Handing a doc id to a task endpoint
// gets back 401 "Team not authorized" (OAUTH_027), which reads like a bad
// token, so agents retry or blame the key instead of switching tools.
export const DOC_LIKE_ID = /^(?=[a-z0-9]*\d)[a-z0-9]{6,}-\d+$/;

export const TASK_ID_NOTE =
  ' Task ids look like "86capt3b", or "DEV-123" for a custom id. An id like ' +
  '"2kxuzqnn-872" is a doc, page or chat id, not a task: read docs with ' +
  'list_documents and manage_document_page.';

// Every argument that names a task, in this server's tools and upstream's.
const TASK_ID_KEYS = ['taskId', 'task_id', 'customTaskId', 'otherTaskId'];
const TASK_ID_LIST_KEYS = ['taskIds', 'sourceTaskIds'];

export function findDocLikeTaskId(args) {
  if (!args || typeof args !== 'object') return null;
  const hit = (v) => typeof v === 'string' && DOC_LIKE_ID.test(v.trim());
  for (const key of TASK_ID_KEYS) if (hit(args[key])) return args[key].trim();
  for (const key of TASK_ID_LIST_KEYS) {
    const list = Array.isArray(args[key]) ? args[key] : [];
    const found = list.find(hit);
    if (found) return found.trim();
  }
  if (Array.isArray(args.tasks)) {
    for (const item of args.tasks) {
      const found = findDocLikeTaskId(item);
      if (found) return found;
    }
  }
  return null;
}

export const docIdRefusal = (name, id) =>
  `${name}: "${id}" is a doc, page or chat id, not a task id, so ClickUp ` +
  'would answer 401 "Team not authorized". For a doc, call ' +
  `manage_document_page with action "list" and documentId "${id}" to see its ` +
  'pages, then action "get" with the page ids to read them. Task ids look ' +
  'like "86capt3b" or "DEV-123".';

// The nine tools this server exposes by default. Deliberately excludes
// upstream's tenth, attach_file_to_task: it uploads a local file into ClickUp,
// which turns any prompt injection an agent reads into a data-egress path.
// Set ENABLED_TOOLS yourself to include it.
export const DEFAULT_TOOLS = [
  'get_workspace_hierarchy', // read:  spaces -> folders -> lists
  'search_tasks',            // read:  by id, by list, or workspace-wide filters
  'manage_task',             // write: create / update / delete / move / duplicate
  'task_comments',           // read+write: get / add comments
  'get_container',           // read:  details of one list or folder
  'manage_container',        // write: create / update / delete lists and folders
  'find_members',            // read:  resolve a name or email to an assignee id
  'operate_tags',            // read+write: list / create / update / delete tags
  'task_time_tracking',      // read+write: get / start / stop / add / delete entries
];

export const NATIVE_TOOLS = [
  {
    name: 'get_task',
    description:
      'Read ONE task in full, as a compact card (READ-ONLY): the whole ' +
      'description as markdown, status and priority, list and parent, ' +
      'assignees and watchers, created/start/due/closed dates, time estimate ' +
      'and tracked time, tags, every custom field that has a value (drop-down ' +
      'and label values resolved to their names), checklists with their ' +
      'items, dependencies, linked tasks, attachments, and the statuses the ' +
      'task\'s list allows. Use this whenever you need the details or the ' +
      'description of a known task, and ALWAYS before rewriting its ' +
      'description: an update replaces the description, it does not append.',
    annotations: {
      title: 'One task in full',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description:
            'REQUIRED: id of the task, e.g. "86capt3b". A prefixed custom id ' +
            'like "DEV-123" works too. NOT a doc id like "2kxuzqnn-872".',
        },
        include_list_statuses: {
          type: 'boolean',
          description:
            'Also list the statuses available in the task\'s list (one extra ' +
            'request, default: true)',
        },
      },
      required: ['taskId'],
    },
  },
  {
    name: 'get_list_statuses',
    description:
      'List every status a ClickUp list allows, in board order, with its ' +
      'type (open, custom, done, closed) (READ-ONLY). Use this before setting ' +
      'a task\'s status or filtering search_tasks by status: status names ' +
      'are per list and must match exactly, and get_container does not ' +
      'return them.',
    annotations: {
      title: 'Statuses of a list',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: 'object',
      properties: {
        listId: {
          type: 'string',
          description: 'REQUIRED: id of the list, e.g. "901234567890".',
        },
      },
      required: ['listId'],
    },
  },
  {
    name: 'get_task_tree',
    description:
      'Read a task together with ALL its nested subtasks, at every depth, in ' +
      'ONE call (READ-ONLY). Use this whenever the question involves subtasks, ' +
      'children, breakdown or progress of a task, and never fetch subtasks one ' +
      'by one. Returns a compact indented tree (id, status, name, assignees) ' +
      'plus a status tally, not full task objects.',
    annotations: {
      title: 'Task tree with all nested subtasks',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description:
            'REQUIRED: id of the root task, e.g. "86capt3b". Works with both ' +
            'regular and custom ids. NOT a doc id like "2kxuzqnn-872".',
        },
        include_closed: {
          type: 'boolean',
          description: 'Include closed/done subtasks (default: true)',
        },
        max_depth: {
          type: 'number',
          description: 'Maximum nesting depth to walk (default: 10)',
        },
      },
      required: ['taskId'],
    },
  },
  {
    name: 'get_task_activity',
    description:
      'Read the FULL activity log of a task in ONE call (READ-ONLY): every ' +
      'system event — status changes, due/start date moves, assignees, ' +
      'watchers, tags, priority, name and description edits, custom fields, ' +
      'list/folder moves, attachments, checklists, time estimates, task ' +
      'relationships — merged with the comments into one chronological view ' +
      'with who did what and when. Use this for any question about the ' +
      'history of a task ("who changed the deadline", "when did it move to in ' +
      'progress", "who assigned this", "what happened last week"). ' +
      'task_comments only returns comments and answers none of those.',
    annotations: {
      title: 'Full task activity log',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description:
            'REQUIRED: id of the task, e.g. "86capt3b". Works with both ' +
            'regular and custom ids. NOT a doc id like "2kxuzqnn-872".',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of events to return (default: 100)',
        },
        include_comments: {
          type: 'boolean',
          description:
            'Include comments alongside the system events (default: true)',
        },
        fields: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Only return these event kinds. Use the raw ClickUp field names: ' +
            'status, assignee_add, assignee_rem, watcher_add, watcher_rem, ' +
            'due_date, start_date, priority, tag, name, content, comment, ' +
            'section_moved, subcategory, attachment, checklist, ' +
            'checklist_item, time_estimate, time_spent, custom_field, ' +
            'task_creation, linked_task, dependency. Omit for everything.',
        },
        since: {
          type: 'string',
          description:
            'Only events at or after this point. ISO date ("2026-01-31") or a ' +
            'millisecond timestamp.',
        },
        oldest_first: {
          type: 'boolean',
          description:
            'Render oldest event first instead of newest first (default: false)',
        },
      },
      required: ['taskId'],
    },
  },
];

export const NATIVE_TOOL_NAMES = new Set(NATIVE_TOOLS.map((t) => t.name));

export const DESCRIPTION_OVERRIDES = {
  search_tasks:
    'Find tasks. Pick ONE of three modes:\n' +
    '(1) ONE known task: pass taskId. A plain id like "86capt3b" is a taskId — ' +
    'it handles regular AND custom ids, so use it by default. Only use ' +
    'customTaskId for ids with a project prefix like "DEV-123". Putting a ' +
    'plain id in customTaskId fails with a misleading "filter required" error.\n' +
    '(2) One list: pass listId or listName.\n' +
    '(3) Across the workspace: pass at least one real filter (tags, statuses, ' +
    'assignees, list_ids, folder_ids, space_ids, or a date filter). A task id ' +
    'is NOT a filter.\n' +
    'For the full details or description of one known task, prefer get_task, ' +
    'which returns a compact card instead of the raw object.\n' +
    'For the subtasks of a task do NOT use this tool — call get_task_tree, ' +
    'which returns the whole nested tree in one compact call.' +
    TASK_ID_NOTE,
};

// Appended, not replaced: the upstream text still carries the write-side rules
// for these tools, and only the routing hint is missing.
export const DESCRIPTION_SUFFIXES = {
  task_comments:
    `\n\nIDS:${TASK_ID_NOTE}` +
    '\n\nREADING NOTE: this returns comments ONLY. For the history of a task — ' +
    'status changes, due-date moves, assignees, tags, priority, custom ' +
    'fields — call get_task_activity, which returns those events and the ' +
    'comments together.',
  manage_task:
    '\n\nBEFORE YOU WRITE: (1) description / markdown_description REPLACE the ' +
    'whole description, they do not append — read the current one with ' +
    'get_task first, or add a comment with task_comments instead. ' +
    '(2) `parent` is honoured only by create. On update it is silently ' +
    'ignored and the call still reports success, and move changes the list ' +
    'only, so an existing task cannot be re-parented through this tool. ' +
    '(3) Status names are per list: check them with get_list_statuses.' +
    `\n\nIDS:${TASK_ID_NOTE}`,
  task_time_tracking: `\n\nIDS:${TASK_ID_NOTE}`,
  operate_tags: `\n\nIDS:${TASK_ID_NOTE}`,
  list_documents:
    '\n\nIDS: doc ids look like "2kxuzqnn-872". Read a doc with ' +
    'manage_document_page (action "list", then "get"), never with the task tools.',
  manage_document_page:
    '\n\nIDS: documentId and pageId look like "2kxuzqnn-872". To read a ' +
    'doc: action "list" with its documentId, then "get" with the page ids.',
  manage_document:
    '\n\nNOTE: leave `visibility` out. On plans without private docs ' +
    '"PRIVATE" is refused with a 403 that upstream reports as an API key ' +
    'problem; the key is fine. Add pages with manage_document_page.',
  get_container:
    '\n\nNOTE: the statuses of a list are not part of this response — call ' +
    'get_list_statuses for them.',
};

// ── Tool annotations ───────────────────────────────────────────────────────
//
// MCP hosts use these to decide what to warn about before a call: a read-only
// tool can run unattended, a destructive one should not. Upstream ships none,
// so they are declared here, from the same reading of each tool that produced
// the access column in the README. Four hints on every tool, explicitly true
// or false — a missing hint is not the same claim as `false`, and directories
// (OpenAI's among them) reject tools that leave any of them out.
//
// readOnlyHint    the tool cannot modify the workspace
// destructiveHint the tool can remove or overwrite something that existed
// idempotentHint  repeating the same call changes nothing further
// openWorldHint   the tool reaches an external system (always true here: every
//                 one of them talks to the ClickUp API)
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

export const TOOL_ANNOTATIONS = {
  // read
  get_workspace_hierarchy: { title: 'Workspace hierarchy', ...READ_ONLY },
  search_tasks: { title: 'Find tasks', ...READ_ONLY },
  get_container: { title: 'Read a list or folder', ...READ_ONLY },
  find_members: { title: 'Find a workspace member', ...READ_ONLY },
  // write, additive
  task_comments: { title: 'Read and add comments', ...ADDITIVE },
  attach_file_to_task: { title: 'Upload a file to a task', ...ADDITIVE },
  // write, can delete
  manage_task: { title: 'Create, update, move or delete a task', ...DESTRUCTIVE },
  manage_container: {
    title: 'Create, update or delete a list or folder',
    ...DESTRUCTIVE,
  },
  operate_tags: { title: 'List, create, update or delete tags', ...DESTRUCTIVE },
  task_time_tracking: {
    title: 'Read, start, stop or delete time entries',
    ...DESTRUCTIVE,
  },
  // documents, exposed only when DOCUMENT_SUPPORT is on
  manage_document: { title: 'Create or update a document', ...ADDITIVE },
  manage_document_page: {
    title: 'Create, read, list or update document pages',
    ...DESTRUCTIVE,
  },
  list_documents: { title: 'List documents', ...READ_ONLY },
  list_document_pages: { title: 'List document pages', ...READ_ONLY },
  get_document_pages: { title: 'Read document pages', ...READ_ONLY },
  create_document: { title: 'Create a document', ...ADDITIVE },
  create_document_page: { title: 'Create a document page', ...ADDITIVE },
  update_document_page: { title: 'Update a document page', ...DESTRUCTIVE },
};

// One pass over the tool list the child returns: the descriptions this server
// rewrites, then the annotations. Upstream's own annotation wins wherever it
// declares one — this fills gaps, it does not overrule the server that
// implements the tool.
export function decorateChildTools(tools) {
  if (!Array.isArray(tools)) return tools;
  return tools.map((tool) => {
    if (!tool || typeof tool !== 'object') return tool;
    const override = DESCRIPTION_OVERRIDES[tool.name];
    const suffix = DESCRIPTION_SUFFIXES[tool.name];
    const defaults = TOOL_ANNOTATIONS[tool.name];
    if (!override && !suffix && !defaults) return tool;

    const base = override ?? tool.description ?? '';
    const decorated = { ...tool };
    if (override || suffix) {
      decorated.description = suffix ? `${base}${suffix}` : base;
    }
    if (defaults) {
      decorated.annotations = { ...defaults, ...(tool.annotations || {}) };
    }
    return decorated;
  });
}

export const foldKey = (key) => String(key).toLowerCase().replace(/[^a-z0-9]/g, '');

// Spellings that do not fold to the canonical name on their own. Each maps to
// candidates in order; the first one the tool actually declares wins, so a
// bare `id` is a taskId for the task tools and a listId for the list one.
export const ARG_SYNONYMS = {
  id: ['taskId', 'listId', 'commentId', 'messageId', 'channelId', 'fieldId'],
  task: ['taskId'],
  list: ['listId'],
  tasks: ['taskIds', 'tasks'],
  taskid: ['taskId', 'taskIds'],
  dependson: ['otherTaskId'],
  linkstotaskid: ['otherTaskId'],
  parent: ['otherTaskId'],
  parentid: ['otherTaskId'],
  channel: ['channelId'],
  message: ['messageId'],
  comment: ['commentId'],
  field: ['fieldId'],
  content: ['text'],
  commenttext: ['text'],
  sourcetaskids: ['sourceTaskIds'],
};

const NATIVE_ARG_SPECS = new Map(
  [...NATIVE_TOOLS, ...EXTRA_TOOLS].map((tool) => {
    const props = tool.inputSchema?.properties || {};
    const byFold = new Map(
      Object.keys(props).map((name) => [foldKey(name), name]),
    );
    return [tool.name, { byFold, props }];
  }),
);

export function coerceArg(value, type) {
  if (value === null || value === undefined) return value;
  if (type === 'number' && typeof value === 'string' && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : value;
  }
  if (type === 'boolean' && typeof value === 'string') {
    const v = value.trim().toLowerCase();
    if (v === 'true' || v === 'yes' || v === '1') return true;
    if (v === 'false' || v === 'no' || v === '0') return false;
  }
  if (type === 'array' && typeof value === 'string') {
    // A model that serialises an array of objects sends JSON, not a list.
    if (value.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        /* fall through to the comma split */
      }
    }
    return value.split(',').map((part) => part.trim()).filter(Boolean);
  }
  if (type === 'array' && !Array.isArray(value)) return [value];
  return value;
}

export function normaliseArgs(name, args) {
  const spec = NATIVE_ARG_SPECS.get(name);
  if (!spec || !args || typeof args !== 'object') {
    return { args: args && typeof args === 'object' ? args : {}, renamed: [] };
  }

  const out = {};
  const renamed = [];
  for (const [key, value] of Object.entries(args)) {
    const fold = foldKey(key);
    const canonical =
      spec.byFold.get(fold) ||
      (ARG_SYNONYMS[fold] || []).find((name) => name in spec.props);
    if (!canonical) {
      out[key] = value; // unknown key: hand it over untouched
      continue;
    }
    // Both spellings can arrive at once; the one carrying a value wins.
    const held = out[canonical];
    if (held !== undefined && held !== null && held !== '') continue;
    if (canonical !== key) renamed.push(`${key}->${canonical}`);
    out[canonical] = coerceArg(value, spec.props[canonical]?.type);
  }
  return { args: out, renamed };
}
