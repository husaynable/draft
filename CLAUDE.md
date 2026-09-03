# CLAUDE.md — Claude Code Instructions

## Overview
Fullstack Head-to-Head Fantasy Premier League (EPL) Draft application between two managers: **Husain (`hus`)** and **Said-Husain (`saidhus`)**. Built with **Analog.js**, **Angular v22+**, **Nitro/h3**, **Supabase (PostgreSQL + Realtime + Edge Functions)**, and **Spartan UI / Tailwind CSS**.

## Common Commands
```bash
npm run dev           # Start Vite/Analog development server (http://localhost:5173)
npm run build         # Build client and Nitro server for production (target: Vercel)
npm run test          # Run unit tests via Vitest
npm run lint          # Run ESLint check
npm run format        # Format with Prettier
npm run supabase:types # Regenerate TypeScript database types from Supabase
```

## Architecture & Code Organization
- `src/app/pages/`: File-based routes for Analog.js (`index.page.ts`, `draft.page.ts`, `stats.page.ts`, `login.page.ts`).
- `src/app/components/`: Modular UI components (`picks-list`, `picks-field` football pitch, `start-gameweek-modal`, `player-stats-popover`, `theme-toggle`).
- `src/app/core/`: Application services (`auth.service.ts`, `draft.service.ts`, `picks.service.ts`, `supabase.service.ts`, `theme.service.ts`) and route guards (`auth.guard.ts`).
- `src/server/routes/api/v1/`: Nitro server routes / BFF using `h3` (`draft/state`, `draft/pick`, `draft/start`, `players/search`, `stats/`).
- `src/server/supabase.ts`: Server-side Supabase client and `CURRENT_SEASON` constant (`'2026-2027'`).
- `libs/ui/`: Spartan UI Helm primitives (Tailwind CSS + CVA + Brain primitives).
- `supabase/functions/gameweek_processer`: Supabase Edge Function that fetches official FPL scores from `fantasy.premierleague.com` and calculates captain points.
- `supabase/migrations/`: SQL schemas, views, and indexes with season isolation.

## Business & Domain Logic
1. **Managers**: Two managers (`hus` and `saidhus`). Logged-in state stored in `localStorage` and managed by `AuthService`.
2. **Draft Mechanics**:
   - 22 total picks per gameweek (11 per team).
   - Turn 1 of gameweek 1 defaults to `hus`. In subsequent gameweeks, previous gameweek winner picks first.
   - Alternating turns thereafter (`picksCount % 2 === 0`).
   - Budget tracked per gameweek (default £300m / £100m).
   - Realtime syncing using Supabase Realtime channel on `picks` table.
   - 1 captain per team (`is_captain: true`) gets **2x** points.
3. **Seasons**: Active season is `2026-2027`. All DB queries and views filter by `season = CURRENT_SEASON`.

## Coding Conventions & Best Practices
- **Reactivity**: Strictly use Angular Signals (`signal`, `computed`, `effect`, `resource`). Never mutate signals with `.mutate()`; use `.set()` or `.update()`.
- **Components**: Standalone components only. Do not specify `standalone: true` in `@Component` decorators (it is default). Use `ChangeDetectionStrategy.OnPush`.
- **Inputs/Outputs**: Use `input()` and `output()` signal functions instead of legacy decorators.
- **Templates**: Use native control flow (`@if`, `@else`, `@for (item of items; track item.id)`, `@switch`). Do NOT use `*ngIf`, `*ngFor`.
- **Styles**: Tailwind CSS utility classes and Spartan UI (`@spartan-ng/helm`) components. No `ngClass`/`ngStyle` (use `[class]` and `[style]` bindings).
- **Backend Handlers**: Use `defineEventHandler` from `h3` with proper error throwing via `createError`.
