# ADR-0005 — AI features use local open-weight models only

- **Status:** accepted · **Date:** 2026-12-20

## Context
Summarize, translate, chat, the agent and form detection need ML. Hosted LLM APIs cost money and send user documents to third parties.

## Decision
All inference runs locally through Ollama (OpenAI-compatible API) and local embedding models. Model names are config, and only models with permissive licenses are pinned. Every AI feature has a non-LLM fallback (rules planner, extractive summary, Argos Translate) or is hidden when no model is installed.

## Consequences
+ $0 inference, privacy, works offline.
− Lower quality than frontier models, and slow on CPU. This is mitigated by RAG, strict prompts, guardrails and deterministic rules before the LLM.
