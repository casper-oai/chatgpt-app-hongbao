# Technical Design: Hongbao App on Apps SDK + MCP

## Objective

Build a ChatGPT app that generates a custom hongbao from a user prompt and selected template, then renders the result in a widget UI.

## Existing Architecture in This Repo

### Server Composition

- `index.ts` composes the app:
  - loads `toolDefinitions` from `tools/index.ts`
  - builds a widget catalog via `createWidgetCatalog(...)`
  - starts an SSE MCP server via `startSseServer(...)`
- MCP transport endpoints:
  - `GET /mcp` for SSE stream
  - `POST /mcp/messages?sessionId=...` for MCP messages
- Static widget assets are served from `/assets/*`.

### Tool Registration and Metadata

- Each tool is defined with `defineTool(...)` (`utils/define-tool.ts`):
  - Zod input schema is declared once
  - MCP `inputSchema` is derived automatically
- `createWidgetCatalog(...)` (`utils/widget-catalog.ts`) maps tool defs into:
  - MCP `tools` output (`list_tools`)
  - resource/resourceTemplate entries (`list_resources`, `list_resource_templates`)
  - descriptor metadata including:
    - `_meta["openai/outputTemplate"]`
    - `_meta["openai/toolInvocation/invoking"]`
    - `_meta["openai/toolInvocation/invoked"]`
    - `_meta["openai/widgetAccessible"]`

### Tool Call Lifecycle

1. ChatGPT discovers tools through `list_tools`.
2. ChatGPT selects and calls a tool via `call_tool`.
3. `createMcpServer(...)` validates inputs using the tool Zod schema (`input.parse`).
4. Tool `handler(input)` returns:
   - `content` (assistant-readable text)
   - `structuredContent` (model + widget data)
   - optional `_meta` (widget-only data)
5. Response includes invocation metadata so host can render progress status.
6. Host loads widget template URI (`ui://widget/<name>.html`) and renders iframe UI.

### Widget Data Model in This Repo

- UI reads tool output via `useWidgetProps(...)` (`window.openai.toolOutput`).
- UI reads/persists widget-local state via `useWidgetState(...)`:
  - source: `window.openai.widgetState`
  - persistence: `window.openai.setWidgetState(...)`
- UI can access host context APIs from `window.openai` (display mode, modal, tool calls, follow-up messages).

## Hongbao Feature Design

### UI to Build

Create a new widget at `ui/hongbao/index.tsx` that includes:

- template selection (preset cards/thumbnails)
- prompt input (e.g., tone, recipient, message intent)
- generated preview (SVG/image/canvas-backed render)
- variant chooser (multiple generated options)
- regenerate/refine controls
- final confirmation CTA (e.g., "Use this hongbao")

Use `useWidgetProps` for initial tool result and `useWidgetState` for interactive edits between rerenders.

### Tool Design

Add a tool file: `tools/hongbao-create.ts`.

Recommended input schema:

- `templateId: string`
- `prompt: string`
- optional controls:
  - `language`
  - `tone`
  - `palette`
  - `motifs` (array)

Recommended `structuredContent` shape:

- `hongbaoId: string`
- `templateId: string`
- `messageText: string`
- `preview`:
  - `svg` or `imageUrl`
- `designTokens`:
  - colors, typography, motif placements
- `variants`: array of alternate designs

Optional widget-only `_meta`:

- heavy or private fields not needed by the model (full render params, debug traces, generation metadata).

Register the tool in `tools/index.ts` and set `ui: "hongbao"` so it maps to `ui://widget/hongbao.html`.

### Optional Second Tool for In-Widget Regeneration

Add `tools/hongbao-update.ts` if the widget should regenerate from user interactions without requiring a new chat turn.

- widget calls `window.openai.callTool("hongbao-update", ...)`
- tool returns updated `structuredContent`
- widget rerenders from the new output

## End-to-End User Query Flow (Target)

Example query: "Design a cute Lunar New Year hongbao for my niece with rabbit motifs."

1. Model selects `hongbao-create` based on tool metadata.
2. Tool receives normalized args (`templateId`, prompt, style fields).
3. Tool generates hongbao payload and returns `structuredContent`.
4. Host resolves output template (`ui://widget/hongbao.html`) and mounts widget.
5. Widget reads `toolOutput`, renders the design, and supports edits.
6. Optional in-widget updates call `hongbao-update` and refresh output.

## Build and Run Notes

- Build widgets: `pnpm run build`
- Run MCP server: `pnpm run mcp:start` (default `http://localhost:8000/mcp`)
- UI dev preview: `pnpm run dev:vite` (`http://localhost:4444`)

## Key Pitfalls to Avoid

- forgetting to export new tool in `tools/index.ts`
- mismatch between tool `ui` field and widget asset basename
- starting MCP before generating assets
- placing model-visible data in `_meta` instead of `structuredContent`

## Standards Alignment

Design aligns with Apps SDK / MCP Apps expectations:

- structured tool results power UI rendering
- tool descriptors map to UI templates
- `window.openai` bridge supports host context + widget state persistence
- `openai/outputTemplate` compatibility alias is honored by ChatGPT
