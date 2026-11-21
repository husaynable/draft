# AGENTS.md — AI Agent Guidelines for EPL Fantasy Draft

## Project Overview & Domain

**EPL Fantasy Draft** is a fullstack Head-to-Head Fantasy Premier League (FPL) web application designed for a private 2-player league between two managers:
* **`hus`** (Husain)
* **`saidhus`** (Said-Husain)

### Domain Rules & Business Logic

1. **Seasons**:
   * Multi-season support is built-in. Active season constant is defined in `src/server/supabase.ts` (currently `2026-2027`).
   * Database tables and views isolate data by season.
2. **Draft Process**:
   * Runs for each **Gameweek** (игровая неделя).
   * Started via the modal dialog (`StartGameweekModalComponent`) which initializes a new gameweek in `gameweeks` table with allocated budgets for both managers (e.g. £300m or £100m).
   * **Turn Order**:
     * For Gameweek 1: Defaults to `hus`.
     * For subsequent Gameweeks: The manager with more points in the previous gameweek picks first (`all_results_v2` view).
     * Alternating turns: `picksCount % 2 === 0` -> first manager, otherwise the second manager.
   * **Picks**:
     * Total of **22 picks** per gameweek (11 players per team).
     * Each pick specifies: `gameweek`, `season`, `owner`, `player`, `club`, `position`, `price`, `pick_order`, `is_captain`.
     * Football Positions supported: `GK`, `LB`, `CB`, `RB`, `LM`, `CM`, `RM`, `LW`, `AM`, `RW`, `CF`, `ST`.
     * Captaincy: One player per team can be designated as captain (`is_captain: true`), granting **2x** fantasy points.
     * Realtime Sync: Pick updates are pushed live across clients via Supabase Realtime channel (`postgres_changes` on `picks`).
3. **Points Processing & Scoring**:
   * Points are fetched from the official Fantasy Premier League API:
     `https://fantasy.premierleague.com/api/element-summary/{player.fantasy_id}/`
   * A Supabase Edge Function (`supabase/functions/gameweek_processer`) runs periodically/on demand, calculates points (doubling captain score), and saves them into the `results` table.
4. **App Views**:
   * **Home (`/`)**: Gameweek results breakdown, points comparison, switcher between List view (`PicksListComponent`) and interactive Pitch/Field view (`PicksFieldComponent`).
   * **Draft (`/draft`)**: Live drafting interface with real-time budget tracking, turn notification, player autocomplete search, and position picker.
   * **Stats (`/stats`)**: Historical analytics including total points, head-to-head gameweek wins/draws, and individual player performance averages.
   * **Login (`/login`)**: Client-side profile selector (`hus` / `saidhus`) persisted in `localStorage` and protected via `authGuard`.

---

## Technical Stack & Architecture

### Fullstack Architecture
* **Meta-framework**: [Analog.js](https://analogjs.org) (v2.7+) on top of Vite and Angular.
* **Frontend**:
  * Angular v22+ (Standalone components, Zoneless / Signals-driven state management, `@if`/`@for` control flow).
  * Change Detection: `ChangeDetectionStrategy.OnPush` everywhere.
  * Angular CDK: Overlay & Portals for modals.
  * UI Layer: Spartan UI (`@spartan-ng/brain` unstyled primitives + `@spartan-ng/helm` styled components in `libs/ui`) + Tailwind CSS v4 + `@ng-icons/lucide`.
* **Backend (BFF / Server Routes)**:
  * Nitro engine with `h3` event handlers located in `src/server/routes/api/v1/`.
  * Deployment target: Vercel serverless functions (`preset: 'vercel'` in `vite.config.ts`).
* **Database & Cloud**:
  * Supabase PostgreSQL instance with views, tables, RLS, and Realtime WebSocket subscriptions.
  * Supabase Edge Functions (Deno) in `supabase/functions/`.
  * Keep-alive ping script in `scripts/keep-alive.js` to prevent inactivity pausing on free tier.

---

## Directory Structure

```
├── .agents/                    # Agent skills and guidelines (spartan UI, tm-market-values)
├── libs/ui/                    # Spartan Helm UI components (customizable Tailwind primitives)
│   ├── icon/
│   ├── select/
│   └── utils/
├── src/
│   ├── app/
│   │   ├── components/         # Reusable UI components (picks-list, picks-field, modals, popovers)
│   │   ├── core/               # Services (auth, draft, picks, supabase, theme) & guards
│   │   ├── pages/              # Analog file-based routes (index.page.ts, draft.page.ts, stats.page.ts, login.page.ts)
│   │   ├── app.config.ts       # Client application configuration
│   │   └── app.ts              # Root navigation & layout shell
│   ├── server/
│   │   ├── routes/api/v1/      # Nitro API endpoints (draft/state, draft/pick, draft/start, players, stats)
│   │   └── supabase.ts         # Server Supabase client & season constants
├── supabase/
│   ├── functions/              # Deno Edge Functions (gameweek_processer)
│   ├── migrations/             # SQL migrations (schema, views, indexes, season isolation)
│   └── config.toml
├── .instructions.md            # Angular & TypeScript coding persona and styleguide
├── best-practices.md           # Quick reference for Angular & TS best practices
└── CLAUDE.md                   # Instructions for Claude Code / Anthropic agents
```

---

## Key Development Commands

```bash
# Run local dev server (Vite + Analog)
npm run dev        # or npm start

# Production build
npm run build

# Run unit tests (Vitest)
npm run test

# Linting & Formatting
npm run lint
npm run format

# Supabase CLI commands
npm run supabase:start
npm run supabase:types      # Regenerates database.types.ts from current Supabase schema
npm run supabase:keep-alive # Ping database to prevent pause

# Refresh TM market values in public/tm-market-values.json
# (see .agents/skills/tm-market-values/SKILL.md; respects overrides.json)
python3 .agents/skills/tm-market-values/update_tm_prices.py
```

---

## Coding Standards for AI Agents

1. **Reactivity & Signals**:
   * Use Angular Signals (`signal()`, `computed()`, `effect()`, `resource()`) for all state management.
   * Prefer `input()` and `output()` functions over decorators (`@Input`, `@Output`).
   * Never mutate signals directly; use `.update()` or `.set()`.
2. **Components**:
   * Always standalone components.
   * Do NOT add `standalone: true` in decorator metadata (it is the default in modern Angular).
   * Strictly adhere to `ChangeDetectionStrategy.OnPush`.
   * For styling use Tailwind CSS and Spartan UI components (`libs/ui`). Do not invent custom CSS classes when Spartan variants or Tailwind utilities exist.
   * Do not use `ngClass` or `ngStyle`; use standard Angular `[class.foo]` / `[class]` and `[style]` bindings.
3. **Control Flow**:
   * Use built-in `@if`, `@else`, `@for (item of items; track item.id)`, `@switch` instead of `*ngIf`, `*ngFor`.
4. **Backend Endpoints (`src/server/routes/api/`)**:
   * Use `defineEventHandler` from `h3`.
   * Respect season filtering (`CURRENT_SEASON`).
   * Always validate incoming payloads and throw structured errors via `createError({ statusCode, statusMessage })`.
5. **Database Queries**:
   * Prefer using typed views (`all_results_v2`, `unprocessed_players`) generated in `database.types.ts`.
