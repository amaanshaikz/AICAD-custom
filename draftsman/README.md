# Draftsman: AI CAD designer

Describe a design in plain words. Draftsman asks for anything it still needs, draws a preview beside the chat, takes changes, and when you approve it generates the CAD files (DXF for AutoCAD, plus PDF and SVG) and saves them to your Library.

## Quick start (local dev)

Requirements: Node 22+ and Docker Desktop.

```bash
npm install
```

```bash
npm run db:up
```

```bash
cp .env.example .env
```

Then give the app Claude credentials, either way works:

- **Sign in** (no key to paste): install Anthropic's `ant` CLI and run `ant auth login`.
- **API key:** create one at platform.claude.com → Settings → API keys and put it in `.env` as `ANTHROPIC_API_KEY=...`.

```bash
npm run dev
```

Open http://localhost:3000. Database migrations run automatically when the server starts.

**No credentials yet?** Set `AI_MODE=mock` in `.env`. A scripted assistant then walks you through the whole flow (questions → preview → change → approve → download) with a sample 2BHK plan. A "Demo mode" badge shows while it's on.

## Run everything in Docker

```bash
docker compose --profile app up --build
```

This starts Postgres and the app on http://localhost:3000, using the same `.env` file (or variables from your shell). Add `AI_MODE=mock` to try it without a key.

## How it works

```
chat ──► Claude (tools: ask_questions, submit_design)
             │  structured JSON spec
             ▼
        validate (zod) ──► analyse (fit, overlaps, doors, reachability)
             │  errors go back to Claude, which fixes the spec and resubmits
             ▼
        drawing model (layers + entities)
             ├─► SVG  : live preview, click rooms to point at them
             ├─► DXF  : AutoCAD, mm units, A-WALL / A-DOOR / A-GLAZ … layers
             └─► PDF  : A3 sheet, standard scale, title block
```

- Claude never writes CAD geometry. It writes a small JSON spec, and deterministic code turns that spec into the drawing, so the preview and the exported files always match.
- Each change creates a new **version**. You can view earlier versions in the preview panel and approve any of them.
- **Approve & generate CAD** renders the DXF, PDF and SVG and stores them in Postgres with the design. They appear in the **Library**.

### Design types

| Type | What it draws |
|---|---|
| `floor_plan` | Apartments and houses: rooms on a grid, exterior and interior walls, doors with swings, windows, stairs, multiple floors, room names, areas, chain dimensions, north arrow. Units in mm, shown in mm, m or ft-in. |
| `generic_2d` | Any other 2D part or layout (plates, brackets, site sketches): lines, polylines, rectangles, circles, arcs, text, dimensions, on named layers. |

To add a type, create `src/cad/templates/<type>/` with a zod schema, a prompt guide and a `build()` that returns a drawing, then register it in `src/cad/registry.ts`.

## Project layout

```
src/
  app/                 pages (home, chat/[id], library) and API routes
  components/          sidebar, chat view, composer, question card, preview panel
  ai/                  system prompt, tools, Claude and mock providers, turn loop
  cad/                 drawing model, SVG/DXF/PDF writers, design templates
  db/                  Drizzle schema, client, migrations runner
drizzle/               SQL migrations
```

## Scripts

| Command | Does |
|---|---|
| `npm run dev` | Dev server on :3000 |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | CAD engine tests (geometry, validation, DXF round-trip, PDF) |
| `npm run typecheck` / `npm run lint` | Type check and lint |
| `npm run db:up` | Start Postgres in Docker (localhost:5433) |
| `npm run db:generate` | New migration after editing `src/db/schema.ts` |

## Configuration

| Variable | Default | |
|---|---|---|
| `DATABASE_URL` | `postgres://draftsman:draftsman@localhost:5433/draftsman` | |
| `ANTHROPIC_API_KEY` | (none) | Or sign in with `ant auth login` instead |
| `AI_MODE` | `anthropic` | `mock` for the scripted demo |
| `ANTHROPIC_MODEL` | `claude-opus-5-5` | |
| `ANTHROPIC_EFFORT` | `high` | `low` … `max` |

## Notes

- **DWG:** AutoCAD opens DXF directly. If you need `.dwg` files, convert the DXF with the free ODA File Converter.
- Floor plans are schematic design drawings (walls, openings, rooms, dimensions), not construction documents. Have them checked against local building codes.
