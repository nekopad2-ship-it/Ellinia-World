# Great Sage + Thread Sight v1

## Intent
Great Sage and Thread Sight are authored, bounded systems. They interpret existing backend truth and never create mechanics.

## Great Sage
- Invocation: explicit player action (`/campaigns/:id/great-sage`).
- Voice: transcript role `great-sage`.
- Scope: strategic interpretation of known state (HP, location, combat pressure, companion presence).
- Forbidden: introducing new rules, items, classes, or progression systems.

## Thread Sight
- Invocation: explicit player action (`/campaigns/:id/thread-sight`).
- Voice: transcript role `system` with structured analysis lines.
- Allowed targets: authored/known runtime entities only (`enemy`, `item`, `location`, `companion`).
- Scope: reveal bounded authored fields and tactical implications.
- Forbidden: freeform lore invention, speculative mechanics, unauthorized target inspection.

## Safety/Legality
- Backend validates campaign and target legality.
- Invalid targets fail with explicit errors.
- No runtime state mutation beyond transcript/turn-history continuity.
