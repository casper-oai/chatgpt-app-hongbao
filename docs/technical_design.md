# Technical Design: Hongbao App on Apps SDK + MCP

## Objective

Build a ChatGPT-native Hongbao app that supports multi-user group activity across separate threads:

- users create/join groups
- users send hongbaos using `random`, `equal`, or `first_click` distribution
- users open hongbaos and attach reaction videos
- users view wallet totals and full history
- users interact through both UI controls and natural language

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
- `createWidgetCatalog(...)` (`utils/widget-catalog.ts`) maps tool definitions into:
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

## Additional Technical Requirements from PDD

### Functional Scope Requirements

- Group workflows:
  - create group
  - join group by code/share link
- Hongbao workflows:
  - send hongbao with total amount, distribution mode, and blessing video URL
  - open hongbao and store claim result + reaction video URL
- Wallet workflows:
  - show cumulative sent and received totals (simulated currency)
- History workflows:
  - full historical list across hongbaos with amounts, timestamps, blessing media, and reaction media
- Multi-user behavior:
  - support concurrent users across separate ChatGPT threads

### Identity and Session Requirements

- No permanent login.
- Each thread receives generated `session_user_id` on first use.
- User provides `display_name`, persisted in memberships/claims.
- All ownership and claim operations resolve against `session_user_id`.

### Domain Model Requirements

```ts
type GroupMember = {
  user_id: string;
  display_name: string;
  joined_at: string;
};

type Group = {
  group_id: string;
  group_code: string;
  group_name: string;
  created_at: string;
  members: GroupMember[];
  hongbaos: string[];
};

type HongbaoClaim = {
  user_id: string;
  display_name: string;
  amount_received: number;
  claimed_at: string;
  reaction_video_url: string;
};

type Hongbao = {
  hongbao_id: string;
  group_id: string;
  sender_id: string;
  sender_name: string;
  total_amount: number;
  distribution_type: "random" | "equal" | "first_click";
  created_at: string;
  blessing_video_url: string;
  status: "active" | "fully_claimed";
  claims: HongbaoClaim[];
  // server-internal deterministic allocation map for random/equal
  allocation_by_user_id?: Record<string, number>;
};
```

### Persistence and Consistency Requirements

- State must persist on backend (JSON file, SQLite, or equivalent durable store).
- History must survive process restart.
- Group/hongbao state must be shared across threads.
- Claims must not duplicate.
- Required uniqueness constraints:
  - unique `group_code`
  - unique membership `(group_id, user_id)`
  - unique claim `(hongbao_id, user_id)`

### Concurrency and Atomicity Requirements

Winner-takes-all and claim handling require strict atomicity:

- Use lock or transaction boundary per `hongbao_id`.
- First successful claim writes claim row and sets status when required.
- Losers receive deterministic error: `"This Hongbao has already been claimed."`

Distribution rules:

- `equal`:
  - split deterministically across eligible members
  - assign per user once on open
- `random`:
  - compute deterministic allocations at creation time
  - stored server-side; sum must exactly equal `total_amount`
- `first_click`:
  - first open gets full amount, then status becomes `fully_claimed`

### Tool Surface Requirements

All backend behavior must be exposed through tools:

- `create_group`
- `join_group`
- `send_hongbao`
- `open_hongbao`
- `get_wallet_summary`
- `get_group_history`

Implementation rules:

- define each tool with `defineTool(...)` + Zod schema
- keep strict schema validation for all inputs
- return deterministic `structuredContent`
- return widget-only/private payloads in `_meta`

If any helper tool should be callable only from the widget, set `_meta.ui.visibility` to `["app"]` so it is hidden from model-side selection.

### UI Requirements

Primary app UI should provide at least three tabs:

1. Group Feed
   - active hongbaos
   - create/join group affordances
   - open buttons and optional floating hongbao animation
2. Wallet
   - total sent
   - total received
3. History
   - all past hongbaos
   - expandable details
   - blessing and reaction media playback links/previews

Recommended structure in this repo:

- `ui/hongbao/index.tsx` as primary multi-tab widget
- optional modal views via `window.openai.requestModal(...)` for send/open flows

### Media Capture Requirements and Runtime Constraint

Required product behavior:

- sender attaches blessing video
- claimer attaches reaction video

Current Apps SDK constraint (verified from OpenAI docs):

- `window.openai.uploadFile(...)` in ChatGPT widget bridge currently supports image formats only (`image/png`, `image/jpeg`, `image/webp`), not video upload.

Design implication:

- video handling must use a backend upload pipeline (for example pre-signed upload URL) or URL-based ingestion, rather than relying on `window.openai.uploadFile` for video files.

### Hybrid Interaction Requirements

The same actions must be achievable from:

- widget controls/buttons
- natural language requests in chat, such as:
  - "Send 100 coins randomly"
  - "Open the latest hongbao"
  - "Show my wallet"

Tool metadata (`title`, `description`, `annotations`) should explicitly reflect these intents to improve model routing.

### Error Handling Requirements

On backend failure, tool responses must provide clear user-facing fallback text:

- `"Failed to send Hongbao."`
- `"Failed to receive Hongbao."`

For already-claimed winner-takes-all:

- `"This Hongbao has already been claimed."`

### Non-Functional Requirements

- support arbitrary group size
- maintain consistency under concurrent claims
- persist history and totals
- no duplicate claims
- remain stable during live multi-session demo

### Demo Acceptance Scenario

1. User A creates a group.
2. User B joins via group code.
3. User A sends `first_click` hongbao.
4. A and B attempt open concurrently.
5. Exactly one claim succeeds.
6. Reaction video link is captured.
7. Wallet totals update correctly.
8. History shows full record.

## Implementation Mapping for This Repo

### New Tool Files

- `tools/create-group.ts`
- `tools/join-group.ts`
- `tools/send-hongbao.ts`
- `tools/open-hongbao.ts`
- `tools/get-wallet-summary.ts`
- `tools/get-group-history.ts`

And register all in `tools/index.ts`.

### Backend Utility Layer

Add app-specific backend modules while keeping `utils/create-mcp-server.ts` and `utils/widget-catalog.ts` generic:

- `utils/hongbao-store.ts` (persistence CRUD)
- `utils/hongbao-locks.ts` (per-hongbao lock/mutex)
- `utils/hongbao-service.ts` (business rules and deterministic allocation logic)

### New UI Widget

- `ui/hongbao/index.tsx` (tab shell + group feed/wallet/history views)
- optional local files for tabs/components/styles within `ui/hongbao/`

## End-to-End User Query Flow (Target)

Example query: "Send a winner-takes-all hongbao to my family group."

1. Model selects `send_hongbao` based on tool metadata.
2. Tool validates input and creates hongbao state.
3. Tool returns `structuredContent` for updated feed.
4. Host resolves `ui://widget/hongbao.html` and mounts widget.
5. Widget renders current feed/wallet/history from `toolOutput`.
6. On open action, `open_hongbao` executes under atomic lock.
7. UI rerenders with claim result and updated totals/history.

## Build and Run Notes

- Build widgets: `pnpm run build`
- Run MCP server: `pnpm run mcp:start` (default `http://localhost:8000/mcp`)
- UI dev preview: `pnpm run dev:vite` (`http://localhost:4444`)

## Key Pitfalls to Avoid

- forgetting to export new tool in `tools/index.ts`
- mismatch between tool `ui` field and widget asset basename
- starting MCP before generating assets
- storing model-required data in `_meta` instead of `structuredContent`
- non-atomic claim implementation for `first_click`
- random split allocations that do not sum exactly to `total_amount`

## Standards Alignment

Design aligns with Apps SDK / MCP Apps expectations:

- structured tool results power UI rendering
- tool descriptors map to UI templates
- `window.openai` bridge supports host context + widget state persistence
- `openai/outputTemplate` compatibility alias is honored by ChatGPT
