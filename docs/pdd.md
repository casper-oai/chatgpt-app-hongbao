# Requirements

## 🧧 Chinese New Year Hongbao App

### OpenAI Apps SDK – Full Requirement Specification

## 1. Product Overview

### 1.1 Objective

Build a ChatGPT-native Hongbao (Red Envelope) distribution app using the OpenAI Apps SDK that allows users to:

- Create/join a family-style group using a group code
- Send simulated-money Hongbaos with an attached recorded blessing video
- Distribute Hongbao using one of three methods:
  - Random split
  - Equal split
  - Winner-takes-all (first click wins)
- Record selfie reaction videos when opening a Hongbao
- View balances and full historical Hongbao activity in a separate tab
- Interact via hybrid experience (UI + natural language)

This app must support live multi-user interaction across separate ChatGPT threads.

## 2. System Architecture

### 2.1 Platform

- Built using OpenAI Apps SDK
- Runs fully within ChatGPT threads
- Backend server required for state persistence
- All business logic handled server-side

### 2.2 State Management Strategy

- Server-side state storage (JSON-based persistence acceptable)
- Atomic operations required for Hongbao claim actions
- Use simple database or JSON store with locking mechanism
- Winner-takes-all must use atomic claim logic

Recommended approach:

- Use in-memory store with file-based JSON persistence OR lightweight database (e.g., SQLite)
- Implement mutex locking per hongbao_id

## 3. User Model

### 3.1 Identity

- No permanent login
- Each user specifies:
  - display_name
- User is identified per ChatGPT thread session
- Each thread holds:
  - session_user_id (UUID generated on first interaction)

### 3.2 Currency

- Simulated currency
- Infinite balance
- However:
  - Track cumulative sent
  - Track cumulative received
- Balances shown in “Wallet” tab

## 4. Group Model

### 4.1 Group Structure

Users can:

- Create group
- Join group using:
  - Group code
  - Shareable link

No persistence beyond app backend required.

### 4.2 Group Schema

```
Group {
  group_id: string (UUID),
  group_name: string,
  created_at: timestamp,
  members: [
    {
      user_id: string,
      display_name: string,
      joined_at: timestamp
    }
  ],
  hongbaos: [hongbao_id]
}
```

## 5. Hongbao Model

### 5.1 Hongbao Schema

```
Hongbao {
  hongbao_id: string (UUID),
  group_id: string,
  sender_id: string,
  sender_name: string,
  total_amount: number,
  distribution_type: "random" | "equal" | "first_click",
  created_at: timestamp,
  blessing_video_url: string,
  status: "active" | "fully_claimed",
  claims: [
    {
      user_id: string,
      display_name: string,
      amount_received: number,
      claimed_at: timestamp,
      reaction_video_url: string
    }
  ]
}
```

## 6. Distribution Logic

### 6.1 Equal Split

- Divide total_amount by number_of_group_members
- All members receive equal share
- No race condition
- Claims auto-assigned when user clicks open

### 6.2 Random Split

- Generate random allocations per member
- Sum must equal total_amount
- Use deterministic allocation at creation time
- Store allocation internally
- On open, assign precomputed amount

### 6.3 Winner-Takes-All

- First user to click “Open Hongbao” receives full amount
- Must use atomic claim:
  - If claims.length == 0:
    - assign full amount
    - mark fully_claimed
  - Else:
    - return error: “Already claimed”

Use mutex/transaction lock to ensure atomicity.

## 7. Reaction Recording

### 7.1 Reaction Capture

- On open:
  - Prompt user to record selfie reaction
- Store video file in backend storage
- Save video URL in claim entry

No AI analysis required.

## 8. Tools (OpenAI Apps SDK)

All backend functionality must be exposed via tools.

### 8.1 Tool: create_group

Input:

```json
{
  "group_name": "string",
  "display_name": "string"
}
```

Output:

```json
{
  "group_id": "string",
  "group_code": "string"
}
```

### 8.2 Tool: join_group

Input:

```json
{
  "group_code": "string",
  "display_name": "string"
}
```

Output:

```json
{
  "group_id": "string",
  "group_name": "string"
}
```

### 8.3 Tool: send_hongbao

Input:

```json
{
  "group_id": "string",
  "total_amount": number,
  "distribution_type": "random" | "equal" | "first_click",
  "blessing_video_url": "string"
}
```

Output:

```json
{
  "hongbao_id": "string",
  "status": "active"
}
```

### 8.4 Tool: open_hongbao

Input:

```json
{
  "hongbao_id": "string",
  "reaction_video_url": "string"
}
```

Output:

```json
{
  "amount_received": number,
  "hongbao_status": "active" | "fully_claimed"
}
```

Must enforce atomic claim.

### 8.5 Tool: get_wallet_summary

Input:

```json
{
  "group_id": "string"
}
```

Output:

```json
{
  "total_sent": number,
  "total_received": number,
  "hongbao_history": [...]
}
```

### 8.6 Tool: get_group_history

Returns full historical hongbao list including:

- blessing videos
- reaction videos
- amounts
- timestamps

## 9. Hybrid Interaction

Users must be able to:

- Click buttons
- OR type:
  - “Send 100 coins randomly”
  - “Open the latest hongbao”
  - “Show my wallet”

Natural language must route to correct tools.

## 10. Failure Handling

If backend error occurs:

Return:

"Failed to send Hongbao."  
"Failed to receive Hongbao."

No retry logic required.

## 11. Concurrency Model

Winner-takes-all requires:

- Atomic lock per hongbao_id
- Only first claim succeeds
- All others receive:
  “This Hongbao has already been claimed.”

## 12. Non-Functional Requirements

- Must support any number of users in group
- Must maintain correct state across threads
- Must not duplicate claims
- Must persist history
- Must handle live demo without crashing

## 13. Hackathon Optimization Requirements

### User Value Clarity

- Clear problem: digital hongbao for remote families
- Measurable value: engagement, interactivity

### Tool Design Quality

- Explicit structured schemas
- Atomic claim action
- Deterministic outputs

### Multi-Turn UX

- Natural language + buttons
- Thread-based state awareness

### Working Demo

- No mock users
- Real multiple ChatGPT sessions
- Live race condition demonstration

### Creativity

- Floating Hongbao UI
- Reaction recording

## 14. Demo Scenario (For Final Presentation)

1. User A creates group
2. User B joins
3. User A sends Winner-Takes-All hongbao
4. Both attempt to open
5. One wins
6. Reaction video appears
7. Wallet tab updates live
8. History tab shows full record

## 15. Explicit Implementation Requirements

- Use OpenAI Apps SDK
- All business logic via tools
- Server state persistence
- Atomic operations for race safety
- JSON schemas strictly validated
- No AI analysis required
- No moderation required
- Infinite simulated currency
