# Security

## Reporting

Report a vulnerability through GitHub's private advisory form:
<https://github.com/breckenreed/clickup-mcp-full/security/advisories/new>, or by
opening an issue if the problem is not sensitive. Please do not post working
exploit detail in a public issue.

## What this server handles

`CLICKUP_API_KEY` is a ClickUp *personal* token. It has no scopes: it acts as
the user who created it, with that user's permissions across the whole
workspace. Treat it as a password, keep it in your MCP client's configuration
rather than in a checked-in file, and create it under a view-only ClickUp
account if the agent should not be able to write.

`CLICKUP_TEAM_ID` is not secret.

## Where the credential can go

- The token is sent only to `https://api.clickup.com`. Requests are constructed
  as `URL` objects and the origin is compared to that constant *before* the
  `Authorization` header is attached; anything else throws. The host is then
  written out literally in the `fetch` call itself, so the destination is
  readable without following a variable (`src/index.mjs`, `clickupRequest`).
- The read-only native tools (`get_task`, `get_list_statuses`,
  `get_task_tree`, `get_task_activity`) issue `GET` only, through a wrapper
  with the method hardcoded. The tools added in 1.2.0 (`src/extra.mjs`) use
  the same helper with one of four fixed verbs and never choose the host;
  they are switched off by any `ENABLED_TOOLS` that does not name them.
- The child process (`@twofeetup/clickup-mcp`) is resolved from this package's
  own dependency. `CLICKUP_MCP_ENTRY` is honoured only when it resolves inside
  that installed package, so it cannot be used to hand the token to arbitrary
  code.
- The child receives an allowlisted environment — the ClickUp variables, the
  tool selection, `REQUEST_SPACING`, `LOG_LEVEL`, `DOCUMENT_*`, and the
  platform variables Node needs — not the full environment of the editor that
  launched the server. `NODE_OPTIONS` is excluded on purpose.
- The token is never written to stdout, stderr, or a tool result. Errors log a
  status code and path.

## Network and transport

The server speaks JSON-RPC over stdio and opens no listening socket:
`ENABLE_SSE=false` and `ENABLE_STDIO=true` are set for the child regardless of
the inherited environment. JSON-RPC batches are refused rather than forwarded.

## Tool surface

Nine upstream tools are exposed by default. Upstream's `attach_file_to_task` is
off unless you enable it explicitly: it uploads a local file into ClickUp,
which turns any prompt injection an agent reads into a data-egress path.

The write tools that *are* enabled (`manage_task`, `manage_container`,
`operate_tags`, `task_comments`, `task_time_tracking`) act with the token's full
permissions. An agent reading task descriptions is reading untrusted text; run
it with per-action confirmation, a view-only token, or a reduced `ENABLED_TOOLS`
list if that matters for your workspace.

## Verifying this yourself

`npm test` runs the whole suite on the standard library alone — no network, no
ClickUp workspace. `test/server.test.mjs` spawns the server as a host would and
asserts the refusals directly: missing credentials stop it, an entry override
pointing outside the installed package is refused, and JSON-RPC batches are
rejected rather than forwarded.

## Supported versions

Fixes land on `main` and are released from it. There are no maintained release
branches.

## What CI checks

`.github/workflows/security.yml` runs on every pull request, on pushes to
main, and weekly:

- **Secret scan.** gitleaks (pinned release, checksum-verified) over every
  commit on every branch and over the checked-out tree. `.gitleaks.toml`
  allowlists only the deliberate fake token used by the leak tests.
- **Credential-leak tests** (`test/leak.test.mjs`). The server runs with a
  canary token and a fetch stub that answers every request with an error body
  echoing the Authorization header. Every native tool is called, hostile ids
  included, and the test fails if the canary shows up in stdout or stderr, or
  if any request goes anywhere but `https://api.clickup.com`. Everything the
  server writes passes through `redact()` in `src/index.mjs`.
- **Dependency audit** (`scripts/audit-gate.mjs`). Fails on any high or
  critical advisory in the runtime tree unless `.audit-allowlist.json` lists it
  with a reason and an expiry date. An expired entry fails too.
- **Dependency review** on pull requests, for newly added vulnerable packages.
