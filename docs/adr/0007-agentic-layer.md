# ADR-0007 — Agentic layer: rules first, local LLM second, guardrails always

- **Status:** accepted · **Date:** 2026-12-20

## Context
We want features no mainstream PDF suite has: natural-language workflows, chat with documents, and MCP access for AI assistants. They must be free, private and safe with untrusted documents.

## Decision
- The agent **plans, it never acts alone**. Plans are workflow JSON, validated by guards and run only after the user confirms.
- A **deterministic rules planner runs before the LLM**. The LLM is only used when the rules aren't confident.
- RAG uses **pgvector in our existing Postgres** with hybrid (vector + full-text) retrieval and Reciprocal Rank Fusion, and answers must cite pages.
- **Guardrails** (input, plan, output) are plain, testable Python with no paid moderation APIs.
- The **MCP server** is generated from the same tool registry, so humans, the agent and external AI clients share one capability surface.

## Consequences
+ A differentiated product that still works without an LLM.
+ One registry → UI, API, agent and MCP stay consistent.
− Guard heuristics need ongoing red-team maintenance (tests in CI).
