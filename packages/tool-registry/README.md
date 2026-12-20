# @quire/tool-registry

`tools.json` is the **single source of truth** for every Quire tool. It drives the web UI, API validation, worker routing, workflow type-checking, the agent's tool catalog and the MCP server.

- `tools.schema.json`: structural schema
- `scripts/check.mjs`: semantic checks (unique ids, known types and categories, queue rules, no defaults on secret fields)
- `src/index.ts`: typed helpers for the web app (`getTool`, `toolsForMime`)

The Python side loads the same file through `apps/backend/app/registry.py`.
