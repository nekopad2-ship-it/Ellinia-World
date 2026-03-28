# Codex Planning Mode Prompt — Ellinia Conversation-First Roadmap

Use this in Codex planning mode **before implementation**.

Read:
- `AGENTS_v5.md`
- `INSTRUCTIONS_v5.md`
- `CODEX_SESSION_PROMPTS_v3_CONVERSATION_FIRST.md`

## Context
Ellinia already has:
- chat schema primitives
- transcript persistence
- active character selection
- char-primary reply mode for freeform turns

But the product still needs conversation substrate before special systems.

## Your task
Create an implementation plan for the next roadmap using the following order:

1. Session 5 — Turn router (conversation / mechanical / hybrid)
2. Session 6 — Speaker governance cleanup
3. Session 7 — Input affordances: Say / Act / Free-Story
4. Session 8 — Memory stack: essentials + triggered lore + rolling summary
5. Session 9 — Canon slice injection
6. Session 10 — Writer controls: retry / edit / branch
7. Session 11 — Great Sage + Thread Sight

## What to output
1. A concise architecture overview
2. Risks / dependencies between sessions
3. Any recommended small schema/type additions before Session 5
4. The exact order you recommend keeping or adjusting, with reasons
5. A per-session implementation checklist
6. Anything from the current repo that may conflict with this roadmap

## Rules
- Do not start coding.
- Do not rewrite the whole app.
- Plan against the current repo state.
- Assume the previous v2 prompt pack has already partly landed.
- Prefer the smallest additive architecture that preserves backend authority but improves conversation feel.
