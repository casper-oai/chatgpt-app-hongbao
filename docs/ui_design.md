Need to rewrite selection: clean up enters, turn into markdown. Remove extra blank lines, use markdown headings, lists. Keep numbering 9A etc. Probably make as `## 9A. Visual UI Requirements` etc. Use quotes around Bubble Board. Ensure concise. Output within markers exactly.## 9A. Visual UI Requirements

### 9A.1 Global Style

- Background: solid white (`#FFFFFF`)
- Primary accent: traditional red for Hongbao elements (e.g., `#E60012`), used for envelopes, badges, highlights
- Typography: clean sans-serif, large enough for mobile readability
- Overall feel: playful, minimal, not cluttered

### 9A.2 Group “Bubble Board” Layout (Main Tab)

The main experience is a Bubble Board representing the group.

**Components**
- **Member Bubble**
  - Circular avatar-like bubble with:
    - Display name text (or initials)
    - Optional small status dot (online/active optional)
  - Bubbles arranged in a loose circle/cluster around the center area
- **Center Arena**
  - Reserved central space where a winner-takes-all Hongbao can float

**Layout Rules**
- Each group member is represented exactly once as a bubble on the board.
- The board supports 2–N users:
  - For small groups (2–8): place bubbles evenly around a circle
  - For larger groups: use a simple force-layout / grid-cluster with light spacing

### 9A.3 Hongbao Visual Objects

- **Standard Hongbao (random/equal)**
  - Appears as a red envelope icon
  - When sent, it animates from sender bubble → recipient bubble
  - Once delivered, it attaches to the recipient bubble as a small “hanging” badge/envelope until opened
  - Recipient bubble shows a count badge if multiple unopened Hongbaos are attached
- **Winner-Takes-All Hongbao**
  - Rendered as a single floating envelope in the center arena
  - Has subtle floating/drifting animation (idle motion)
  - Is clickable/tappable by any member
  - When clicked successfully, it animates to the winner’s bubble and attaches briefly before opening flow begins (or disappears into the bubble)

### 9A.4 Interaction Requirements

- **Sending flow**
  - Sender chooses distribution type + amount + records blessing video
  - On send success:
    - Envelope animates appropriately (to bubbles or to center arena)
    - Group board updates immediately
- **Opening flow (random/equal)**
  - User clicks envelope attached to their own bubble
  - On click:
    - Open Hongbao modal appears
    - Amount revealed
    - Prompts for reaction video capture
    - After completion, envelope disappears from bubble; history entry is created
- **Opening flow (winner-takes-all)**
  - Any user clicks the floating envelope in center arena
  - Backend claim is atomic:
    - Winner sees open modal
    - Losers immediately see message: “Already claimed”
  - After claim:
    - Floating envelope disappears from center
    - History entry is created

### 9A.5 Modals / Panels

- **Open Hongbao Modal**
  - Shows:
    - Sender name
    - Blessing video (playback)
    - Amount received (big text)
    - CTA: “Record Reaction”
- **Record Reaction**
  - Selfie camera capture UI
  - Confirm/retake
  - On success, closes modal and posts reaction to group history

### 9A.6 Tabs

Keep the original tabs, but clarify the main tab:
- Tab 1: Bubble Board (replaces “Group Feed”)
- Tab 2: Wallet
- Tab 3: History

### 9A.7 History UI

- List of all Hongbaos
- Each item shows:
  - Sender, distribution type, total amount, timestamp
  - Blessing video thumbnail/play
  - Expand to show recipients + amounts + reaction video thumbnails

### 9A.8 Accessibility / Responsiveness

- Works on desktop and mobile
- Click targets large enough for touch
- Animations should not block interaction (reduced-motion friendly if available)
