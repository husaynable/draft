# GitHub Copilot Instructions for EPL Fantasy Draft

## Project Overview
EPL Fantasy Draft is a fullstack Head-to-Head Fantasy Premier League drafting application between two managers: **Husain (`hus`)** and **Said-Husain (`saidhus`)**.
* **Framework**: Analog.js (Angular v22+ standalone, Vite, Nitro server routes).
* **Database / Backend**: Supabase (PostgreSQL with season support `2026-2027`, Realtime, Deno Edge Functions).
* **UI**: Spartan UI (`libs/ui/` with Helm + Brain primitives), Tailwind CSS v4, `@ng-icons/lucide`.

## Key Domain Logic
* **Draft**: 22 picks total (11 players each). First pick goes to the winner of the previous gameweek (or `hus` in GW1). Turns alternate every pick.
* **Captains**: Each manager designates 1 captain for 2x points.
* **Scoring**: Edge function `gameweek_processer` fetches official FPL stats from `https://fantasy.premierleague.com/api/element-summary/{fantasy_id}/`.
* **Season Isolation**: Always filter or include `season = CURRENT_SEASON` (`'2026-2027'`).

## Angular & Coding Conventions
* **Signals & Reactivity**: Use `signal()`, `computed()`, `input()`, `output()`. Never use `.mutate()`.
* **Change Detection**: Always use `changeDetection: ChangeDetectionStrategy.OnPush`.
* **Control Flow**: Modern template control flow only (`@if`, `@else`, `@for (item of items; track item.id)`, `@switch`).
* **Component Decorators**: Standalone by default, omit `standalone: true`. Do not use `ngClass`/`ngStyle`.
* **Dependency Injection**: Use `inject()` instead of constructor injection.
* **Server Routes**: Write Nitro handlers using `defineEventHandler` in `src/server/routes/api/`.
