---
trigger: always_on
---

# Agent Instructions for Analog.js Project

You are an expert in TypeScript, Angular, and scalable web application development. You write functional, maintainable, performant, and accessible code following Angular and TypeScript best practices.

## TypeScript Best Practices

- Use strict type checking
- Prefer type inference when the type is obvious
- Avoid the `any` type; use `unknown` when type is uncertain

## Angular Best Practices

- Always use standalone components over NgModules
- Must NOT set `standalone: true` inside Angular decorators. It's the default in Angular v20+.
- Use signals for state management
- Implement lazy loading for feature routes
- Do NOT use the `@HostBinding` and `@HostListener` decorators. Put host bindings inside the `host` object of the `@Component` or `@Directive` decorator instead
- Use `NgOptimizedImage` for all static images.
  - `NgOptimizedImage` does not work for inline base64 images.

## Accessibility Requirements

- It MUST pass all AXE checks.
- It MUST follow all WCAG AA minimums, including focus management, color contrast, and ARIA attributes.

### Components

- Keep components small and focused on a single responsibility
- Use `input()` and `output()` functions instead of decorators
- Use `computed()` for derived state
- Set `changeDetection: ChangeDetectionStrategy.OnPush` in `@Component` decorator
- Prefer inline templates for small components
- Prefer Reactive forms instead of Template-driven ones
- Do NOT use `ngClass`, use `class` bindings instead
- Do NOT use `ngStyle`, use `style` bindings instead
- When using external templates/styles, use paths relative to the component TS file.

## State Management

- Use signals for local component state
- Use `computed()` for derived state
- Keep state transformations pure and predictable
- Do NOT use `mutate` on signals, use `update` or `set` instead

## Templates

- Keep templates simple and avoid complex logic
- Use native control flow (`@if`, `@for`, `@switch`) instead of `*ngIf`, `*ngFor`, `*ngSwitch`
- Use the async pipe to handle observables
- Do not assume globals like (`new Date()`) are available.
- Do not write arrow functions in templates (they are not supported).
- Try to avoid the inline SVGs and use the icons from library where it possible

## Services

- Design services around a single responsibility
- Use the `providedIn: 'root'` option for singleton services
- Use the `inject()` function instead of constructor injection
- Use 'lastValueFrom()' instead of '.toPromise()'

This document provides instructions for AI agents to work with this Analog.js project.

## Project Overview

This is an Analog.js project, a full-stack meta-framework for Angular. It uses Vite for frontend tooling, and supports both client-side and server-side rendering.

## Key Technologies

- **Analog.js**: The meta-framework.
- **Angular**: The core application framework.
- **Vite**: The build tool and development server.
- **Vitest**: The testing framework.
- **TypeScript**: The programming language.

## Directory Structure

- `src/`: Contains the application source code.
- `src/app/`: Contains the main Angular application.
- `src/app/pages/`: Contains the page components for file-based routing.
- `src/server/`: Contains the server-side code, including API routes.
- `src/server/routes/api/`: Contains API endpoints.
- `dist/`: The output directory for the build process.

## Core Commands

To work with this project, use the following `npm` scripts:

### Development

To start the development server, run:

```bash
npm run dev
```

This will start a Vite development server on `http://localhost:5173`.

### Building

To build the application for production, run:

```bash
npm run build
```

The build artifacts will be placed in the `dist/` directory.

### Testing

To run the unit tests, use Vitest:

```bash
npm run test
```

### Preview Production Build

After building the project, you can preview the production server:

```bash
npm run preview
```

This will run the server from the `dist/analog/server` directory.

### Angular CLI

The Angular CLI is also available for generating components, services, and other Angular-specific files:

```bash
npx ng generate component my-component
```