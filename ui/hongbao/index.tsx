import { useCallback, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { useWidgetProps } from "../hooks/use-widget-props";
import "./index.css";

type DistributionType = "random" | "equal" | "first_click";

type Member = {
  user_id: string;
  display_name: string;
  joined_at: string;
};

type Claim = {
  user_id: string;
  display_name: string;
  amount_received: number;
  claimed_at: string;
};

type Hongbao = {
  hongbao_id: string;
  group_id: string;
  sender_id: string;
  sender_name: string;
  total_amount: number;
  distribution_type: DistributionType;
  created_at: string;
  status: "active" | "fully_claimed";
  claims: Claim[];
  recipient_user_ids: string[];
};

type Group = {
  group_id: string;
  group_code: string;
  group_name: string;
  created_at: string;
  members: Member[];
  active_hongbaos: Hongbao[];
  history: Hongbao[];
};

type AppState = {
  session_user_id: string;
  display_name: string | null;
  active_group_id: string | null;
  group: Group | null;
};

type ToolOutput = {
  ok?: boolean;
  error?: string;
  amount_received?: number;
  total_sent?: number;
  total_received?: number;
  hongbao_history?: Hongbao[];
  state?: AppState;
};

type WalletSummary = {
  total_sent: number;
  total_received: number;
  hongbao_history: Hongbao[];
};

function shortDate(timestamp: string): string {
  return new Date(timestamp).toLocaleString();
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function toMoney(value: number): string {
  return value.toFixed(2);
}

function extractStructured<T>(response: unknown): T | null {
  if (!response || typeof response !== "object") {
    return null;
  }

  const raw = response as Record<string, unknown>;

  if (raw.structuredContent && typeof raw.structuredContent === "object") {
    return raw.structuredContent as T;
  }

  if (raw.result && typeof raw.result === "object") {
    const nested = raw.result as Record<string, unknown>;
    if (nested.structuredContent && typeof nested.structuredContent === "object") {
      return nested.structuredContent as T;
    }
  }

  return raw as T;
}

async function callTool<T>(name: string, args: Record<string, unknown>): Promise<T | null> {
  if (!window.openai?.callTool) {
    return null;
  }

  const response = await window.openai.callTool(name, args);
  return extractStructured<T>(response);
}

function memberPosition(index: number, count: number): { left: string; top: string } {
  if (count <= 8) {
    const angle = (2 * Math.PI * index) / Math.max(count, 1) - Math.PI / 2;
    const radius = 39;
    const x = 50 + radius * Math.cos(angle);
    const y = 50 + radius * Math.sin(angle);
    return { left: `${x}%`, top: `${y}%` };
  }

  const cols = Math.ceil(Math.sqrt(count));
  const row = Math.floor(index / cols);
  const col = index % cols;
  const x = 15 + (70 * (col + 0.5)) / cols;
  const y = 16 + (65 * (row + 0.5)) / Math.ceil(count / cols);
  return { left: `${x}%`, top: `${y}%` };
}

function App() {
  const toolOutput = useWidgetProps<ToolOutput>(() => ({}));
  const [appState, setAppState] = useState<AppState | null>(toolOutput.state ?? null);
  const [notice, setNotice] = useState<string | null>(toolOutput.error ?? null);
  const [tab, setTab] = useState<"board" | "wallet" | "history">("board");
  const [displayNameInput, setDisplayNameInput] = useState<string>(""
  );
  const [groupNameInput, setGroupNameInput] = useState<string>("Family Hongbao");
  const [groupCodeInput, setGroupCodeInput] = useState<string>("");
  const [sendAmountInput, setSendAmountInput] = useState<string>("100");
  const [distributionType, setDistributionType] = useState<DistributionType>("random");
  const [walletSummary, setWalletSummary] = useState<WalletSummary | null>(null);
  const [modalAmount, setModalAmount] = useState<number | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  useEffect(() => {
    if (toolOutput.state) {
      setAppState(toolOutput.state);
    }
    if (toolOutput.error) {
      setNotice(toolOutput.error);
    }
  }, [toolOutput]);

  const group = appState?.group ?? null;
  const myUserId = appState?.session_user_id ?? "";
  const activeDisplayName = appState?.display_name ?? "";

  const refreshGroup = useCallback(async () => {
    if (!group?.group_id) {
      return;
    }
    const result = await callTool<ToolOutput>("get_group_history", {
      group_id: group.group_id,
    });
    if (!result) {
      return;
    }
    if (result.state) {
      setAppState(result.state);
    }
    if (result.error) {
      setNotice(result.error);
    }
  }, [group?.group_id]);

  const refreshWallet = useCallback(async () => {
    if (!group?.group_id) {
      return;
    }

    const result = await callTool<ToolOutput>("get_wallet_summary", {
      group_id: group.group_id,
    });

    if (!result) {
      return;
    }

    if (result.error) {
      setNotice(result.error);
      return;
    }

    if (typeof result.total_sent === "number" && typeof result.total_received === "number") {
      setWalletSummary({
        total_sent: result.total_sent,
        total_received: result.total_received,
        hongbao_history: result.hongbao_history ?? [],
      });
    }

    if (result.state) {
      setAppState(result.state);
    }
  }, [group?.group_id]);

  useEffect(() => {
    if (!group?.group_id) {
      return;
    }

    void refreshGroup();

    const timer = window.setInterval(() => {
      void refreshGroup();
    }, 3000);

    return () => {
      window.clearInterval(timer);
    };
  }, [group?.group_id, refreshGroup]);

  useEffect(() => {
    if (!group?.group_id || tab !== "wallet") {
      return;
    }

    void refreshWallet();

    const timer = window.setInterval(() => {
      void refreshWallet();
    }, 3000);

    return () => {
      window.clearInterval(timer);
    };
  }, [group?.group_id, tab, refreshWallet]);

  const pendingByMember = useMemo(() => {
    const output = new Map<string, Hongbao[]>();

    for (const hongbao of group?.active_hongbaos ?? []) {
      if (hongbao.distribution_type === "first_click") {
        continue;
      }

      for (const recipientId of hongbao.recipient_user_ids) {
        const hasClaimed = hongbao.claims.some((claim) => claim.user_id === recipientId);
        if (hasClaimed) {
          continue;
        }
        const list = output.get(recipientId) ?? [];
        list.push(hongbao);
        output.set(recipientId, list);
      }
    }

    return output;
  }, [group?.active_hongbaos]);

  const firstClickHongbaos = useMemo(
    () => (group?.active_hongbaos ?? []).filter((item) => item.distribution_type === "first_click"),
    [group?.active_hongbaos],
  );

  const handleCreateGroup = useCallback(async () => {
    const display = (activeDisplayName || displayNameInput).trim();
    if (!display) {
      setNotice("Display name is required.");
      return;
    }

    setBusy(true);
    setNotice(null);

    const result = await callTool<ToolOutput>("create_group", {
      group_name: groupNameInput,
      display_name: display,
    });

    setBusy(false);

    if (!result) {
      setNotice("Failed to create group.");
      return;
    }
    if (result.state) {
      setAppState(result.state);
    }
    if (result.error) {
      setNotice(result.error);
    }
  }, [activeDisplayName, displayNameInput, groupNameInput]);

  const handleJoinGroup = useCallback(async () => {
    const display = (activeDisplayName || displayNameInput).trim();
    if (!display) {
      setNotice("Display name is required.");
      return;
    }

    setBusy(true);
    setNotice(null);

    const result = await callTool<ToolOutput>("join_group", {
      group_code: groupCodeInput.trim().toUpperCase(),
      display_name: display,
    });

    setBusy(false);

    if (!result) {
      setNotice("Failed to join group.");
      return;
    }
    if (result.state) {
      setAppState(result.state);
    }
    if (result.error) {
      setNotice(result.error);
    }
  }, [activeDisplayName, displayNameInput, groupCodeInput]);

  const handleSendHongbao = useCallback(async () => {
    if (!group?.group_id) {
      return;
    }

    const totalAmount = Number(sendAmountInput);
    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      setNotice("Enter a valid amount.");
      return;
    }

    setBusy(true);
    setNotice(null);

    const result = await callTool<ToolOutput>("send_hongbao", {
      group_id: group.group_id,
      total_amount: totalAmount,
      distribution_type: distributionType,
    });

    setBusy(false);

    if (!result) {
      setNotice("Failed to send Hongbao.");
      return;
    }

    if (result.state) {
      setAppState(result.state);
    }

    if (result.error) {
      setNotice(result.error);
    }
  }, [distributionType, group?.group_id, sendAmountInput]);

  const handleOpenHongbao = useCallback(async (hongbaoId: string) => {
    setBusy(true);
    setNotice(null);

    const result = await callTool<ToolOutput>("open_hongbao", {
      hongbao_id: hongbaoId,
    });

    setBusy(false);

    if (!result) {
      setNotice("Failed to receive Hongbao.");
      return;
    }

    if (result.state) {
      setAppState(result.state);
    }

    if (typeof result.amount_received === "number") {
      setModalAmount(result.amount_received);
    }

    if (result.error) {
      setNotice(result.error);
    }
  }, []);

  if (!group) {
    return (
      <div className="hongbao-app">
        <div className="hb-header">
          <div>
            <div className="hb-title">Hongbao Bubble Board</div>
            <div className="hb-subtitle">Create or join a group to start sending red envelopes.</div>
          </div>
        </div>

        {notice && <div className="hb-alert">{notice}</div>}

        <div className="hb-card hb-auth-grid">
          <input
            className="hb-input"
            placeholder="Display name"
            value={activeDisplayName || displayNameInput}
            onChange={(event) => setDisplayNameInput(event.target.value)}
            disabled={Boolean(activeDisplayName)}
          />

          <div className="hb-card hb-auth-grid">
            <div className="hb-subtitle">Create Group</div>
            <input
              className="hb-input"
              placeholder="Group name"
              value={groupNameInput}
              onChange={(event) => setGroupNameInput(event.target.value)}
            />
            <button className="hb-button" onClick={() => void handleCreateGroup()} disabled={busy}>
              Create
            </button>
          </div>

          <div className="hb-card hb-auth-grid">
            <div className="hb-subtitle">Join Group</div>
            <input
              className="hb-input"
              placeholder="6-char code"
              value={groupCodeInput}
              onChange={(event) => setGroupCodeInput(event.target.value.toUpperCase())}
            />
            <button className="hb-button secondary" onClick={() => void handleJoinGroup()} disabled={busy}>
              Join
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="hongbao-app">
      <div className="hb-header">
        <div>
          <div className="hb-title">{group.group_name}</div>
          <div className="hb-subtitle">
            Code: <strong>{group.group_code}</strong> • You: {appState?.display_name}
          </div>
        </div>
      </div>

      {notice && <div className="hb-alert">{notice}</div>}

      <div className="hb-tabs">
        <button className={`hb-tab ${tab === "board" ? "active" : ""}`} onClick={() => setTab("board")}>
          Bubble Board
        </button>
        <button className={`hb-tab ${tab === "wallet" ? "active" : ""}`} onClick={() => setTab("wallet")}>
          Wallet
        </button>
        <button className={`hb-tab ${tab === "history" ? "active" : ""}`} onClick={() => setTab("history")}>
          History
        </button>
      </div>

      {tab === "board" && (
        <>
          <div className="hb-board">
            <div className="hb-center">
              {firstClickHongbaos[0] && (
                <button
                  className="hb-float-envelope"
                  onClick={() => void handleOpenHongbao(firstClickHongbaos[0].hongbao_id)}
                >
                  🧧
                </button>
              )}
            </div>

            {group.members.map((member, index) => {
              const position = memberPosition(index, group.members.length);
              const pendingList = pendingByMember.get(member.user_id) ?? [];
              const isSelf = member.user_id === myUserId;

              return (
                <div key={member.user_id} className="hb-member" style={position}>
                  <div className={`hb-bubble ${isSelf ? "self" : ""}`}>{initials(member.display_name)}</div>
                  <div className="hb-name">{member.display_name}</div>
                  <div className="hb-envelope-list">
                    {pendingList.slice(0, 3).map((hongbao) => (
                      <button
                        key={hongbao.hongbao_id}
                        className="hb-envelope"
                        onClick={() => void handleOpenHongbao(hongbao.hongbao_id)}
                        disabled={!isSelf}
                        title={!isSelf ? "Only recipient can open" : "Open Hongbao"}
                      >
                        🧧
                      </button>
                    ))}
                    {pendingList.length > 3 && <span className="hb-envelope">+{pendingList.length - 3}</span>}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hb-board-footer">
            <div className="hb-send-grid">
              <input
                className="hb-input"
                value={sendAmountInput}
                onChange={(event) => setSendAmountInput(event.target.value)}
                placeholder="Amount"
              />
              <select
                className="hb-select"
                value={distributionType}
                onChange={(event) => setDistributionType(event.target.value as DistributionType)}
              >
                <option value="random">Random</option>
                <option value="equal">Equal</option>
                <option value="first_click">Winner Takes All</option>
              </select>
              <button className="hb-button" onClick={() => void handleSendHongbao()} disabled={busy}>
                Send
              </button>
            </div>
          </div>
        </>
      )}

      {tab === "wallet" && (
        <div className="hb-list">
          <div className="hb-kv">
            <div className="hb-card">
              <div className="hb-kv-label">Total Sent</div>
              <div className="hb-kv-value">{toMoney(walletSummary?.total_sent ?? 0)}</div>
            </div>
            <div className="hb-card">
              <div className="hb-kv-label">Total Received</div>
              <div className="hb-kv-value">{toMoney(walletSummary?.total_received ?? 0)}</div>
            </div>
          </div>

          <div className="hb-card">
            <div className="hb-subtitle">Recent activity</div>
            <div className="hb-list">
              {(walletSummary?.hongbao_history ?? group.history).slice(0, 6).map((item) => (
                <div key={item.hongbao_id} className="hb-history-item">
                  <div className="hb-history-top">
                    <span>{item.sender_name}</span>
                    <span>{toMoney(item.total_amount)}</span>
                  </div>
                  <div className="hb-subtitle">{shortDate(item.created_at)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "history" && (
        <div className="hb-list">
          {group.history.map((hongbao) => (
            <div key={hongbao.hongbao_id} className="hb-history-item">
              <div className="hb-history-top">
                <span>
                  {hongbao.sender_name} sent {toMoney(hongbao.total_amount)}
                </span>
                <span className="hb-tag">{hongbao.distribution_type}</span>
              </div>
              <div className="hb-subtitle">{shortDate(hongbao.created_at)} • {hongbao.status}</div>
              <details>
                <summary>Claims ({hongbao.claims.length})</summary>
                <div className="hb-list">
                  {hongbao.claims.map((claim) => (
                    <div key={`${hongbao.hongbao_id}-${claim.user_id}`} className="hb-history-top">
                      <span>{claim.display_name}</span>
                      <span>{toMoney(claim.amount_received)}</span>
                    </div>
                  ))}
                </div>
              </details>
            </div>
          ))}
          {group.history.length === 0 && <div className="hb-card">No history yet.</div>}
        </div>
      )}

      {modalAmount != null && (
        <div className="hb-modal-backdrop" onClick={() => setModalAmount(null)}>
          <div className="hb-modal" onClick={(event) => event.stopPropagation()}>
            <div className="hb-title">Hongbao Opened</div>
            <div className="hb-subtitle">You received</div>
            <div className="hb-modal-amount">{toMoney(modalAmount)}</div>
            <button className="hb-button" onClick={() => setModalAmount(null)}>
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const root = document.getElementById("hongbao-root");
if (root) {
  createRoot(root).render(<App />);
}
