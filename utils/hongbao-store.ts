import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

export type DistributionType = "random" | "equal" | "first_click";

type GroupMember = {
  user_id: string;
  display_name: string;
  joined_at: string;
};

export type HongbaoClaimView = {
  user_id: string;
  display_name: string;
  amount_received: number;
  claimed_at: string;
};

export type HongbaoView = {
  hongbao_id: string;
  group_id: string;
  sender_id: string;
  sender_name: string;
  total_amount: number;
  distribution_type: DistributionType;
  created_at: string;
  status: "active" | "fully_claimed";
  claims: HongbaoClaimView[];
  recipient_user_ids: string[];
};

export type GroupView = {
  group_id: string;
  group_code: string;
  group_name: string;
  created_at: string;
  members: GroupMember[];
  active_hongbaos: HongbaoView[];
  history: HongbaoView[];
};

export type AppState = {
  session_user_id: string;
  display_name: string | null;
  active_group_id: string | null;
  group: GroupView | null;
};

export type WalletSummary = {
  total_sent: number;
  total_received: number;
  hongbao_history: HongbaoView[];
};

type GroupRow = {
  group_id: string;
  group_code: string;
  group_name: string;
  created_at: string;
};

type UserRow = {
  user_id: string;
  display_name: string;
  active_group_id: string | null;
};

type MemberRow = {
  user_id: string;
  display_name: string;
  joined_at: string;
};

type HongbaoRow = {
  hongbao_id: string;
  group_id: string;
  sender_id: string;
  sender_name: string;
  total_amount_cents: number;
  distribution_type: DistributionType;
  created_at: string;
  status: "active" | "fully_claimed";
  recipient_count: number;
  allocations_json: string;
  recipient_user_ids_json: string;
};

type ClaimRow = {
  user_id: string;
  display_name: string;
  amount_cents: number;
  claimed_at: string;
};

function nowIso(): string {
  return new Date().toISOString();
}

function toCents(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Amount must be greater than 0.");
  }
  return Math.round(amount * 100);
}

function fromCents(cents: number): number {
  return Number((cents / 100).toFixed(2));
}

function parseJsonObject(input: string): Record<string, number> {
  try {
    const value = JSON.parse(input);
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return {};
    }
    const result: Record<string, number> = {};
    for (const [key, item] of Object.entries(value)) {
      if (typeof item === "number" && Number.isFinite(item)) {
        result[key] = Math.round(item);
      }
    }
    return result;
  } catch {
    return {};
  }
}

function parseJsonStringArray(input: string): string[] {
  try {
    const value = JSON.parse(input);
    if (!Array.isArray(value)) {
      return [];
    }
    return value.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

function makeGroupCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)] ?? "A";
  }
  return code;
}

function computeEqualAllocations(totalCents: number, userIds: string[]): Record<string, number> {
  const allocations: Record<string, number> = {};
  if (userIds.length === 0) {
    return allocations;
  }

  const base = Math.floor(totalCents / userIds.length);
  const remainder = totalCents - base * userIds.length;

  userIds.forEach((userId, index) => {
    allocations[userId] = base + (index === userIds.length - 1 ? remainder : 0);
  });

  return allocations;
}

function computeRandomAllocations(totalCents: number, userIds: string[]): Record<string, number> {
  const allocations: Record<string, number> = {};
  if (userIds.length === 0) {
    return allocations;
  }
  if (userIds.length === 1) {
    allocations[userIds[0] ?? ""] = totalCents;
    return allocations;
  }

  const weights = userIds.map(() => Math.random() + 0.01);
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);

  let assigned = 0;
  userIds.forEach((userId, index) => {
    if (index === userIds.length - 1) {
      allocations[userId] = totalCents - assigned;
      return;
    }

    const ratio = weights[index] / weightSum;
    const amount = Math.max(0, Math.floor(totalCents * ratio));
    allocations[userId] = amount;
    assigned += amount;
  });

  return allocations;
}

export class HongbaoStore {
  private readonly db: DatabaseSync;

  constructor(dbFilePath: string) {
    fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });
    this.db = new DatabaseSync(dbFilePath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.initializeSchema();
  }

  getOrCreateSessionUserId(sessionKey: string): string {
    const existing = this.db
      .prepare(
        `SELECT user_id FROM session_users WHERE session_key = ?`,
      )
      .get(sessionKey) as { user_id: string } | undefined;

    if (existing) {
      return existing.user_id;
    }

    const userId = randomUUID();
    this.db
      .prepare(
        `INSERT OR IGNORE INTO session_users (session_key, user_id, created_at)
         VALUES (?, ?, ?)`,
      )
      .run(sessionKey, userId, nowIso());

    const current = this.db
      .prepare(
        `SELECT user_id FROM session_users WHERE session_key = ?`,
      )
      .get(sessionKey) as { user_id: string } | undefined;

    if (!current) {
      throw new Error("Failed to resolve session user.");
    }

    return current.user_id;
  }

  createGroup(input: {
    sessionUserId: string;
    displayName: string;
    groupName: string;
  }): { group_id: string; group_code: string; state: AppState } {
    const groupName = input.groupName.trim();
    if (groupName.length === 0) {
      throw new Error("Group name is required.");
    }

    const groupId = randomUUID();
    const createdAt = nowIso();
    const groupCode = this.withTransaction(() => {
      const profile = this.ensureUserProfile(input.sessionUserId, input.displayName);

      const code = this.createUniqueGroupCode();
      this.db
        .prepare(
          `INSERT INTO groups (group_id, group_code, group_name, created_at)
           VALUES (?, ?, ?, ?)`,
        )
        .run(groupId, code, groupName, createdAt);

      this.db
        .prepare(
          `INSERT INTO group_members (group_id, user_id, display_name, joined_at)
           VALUES (?, ?, ?, ?)`,
        )
        .run(groupId, input.sessionUserId, profile.display_name, createdAt);

      this.db
        .prepare(
          `UPDATE user_profiles
           SET active_group_id = ?
           WHERE user_id = ?`,
        )
        .run(groupId, input.sessionUserId);

      return code;
    });

    return {
      group_id: groupId,
      group_code: groupCode,
      state: this.getAppState(input.sessionUserId),
    };
  }

  joinGroup(input: {
    sessionUserId: string;
    displayName: string;
    groupCode: string;
  }): { group_id: string; group_name: string; state: AppState } {
    const normalizedCode = input.groupCode.trim().toUpperCase();
    if (normalizedCode.length !== 6) {
      throw new Error("Group code must be 6 characters.");
    }

    const group = this.db
      .prepare(`SELECT group_id, group_name FROM groups WHERE group_code = ?`)
      .get(normalizedCode) as { group_id: string; group_name: string } | undefined;

    if (!group) {
      throw new Error("Group not found.");
    }

    this.withTransaction(() => {
      const profile = this.ensureUserProfile(input.sessionUserId, input.displayName);

      this.db
        .prepare(
          `INSERT OR IGNORE INTO group_members (group_id, user_id, display_name, joined_at)
           VALUES (?, ?, ?, ?)`,
        )
        .run(group.group_id, input.sessionUserId, profile.display_name, nowIso());

      this.db
        .prepare(
          `UPDATE user_profiles
           SET active_group_id = ?
           WHERE user_id = ?`,
        )
        .run(group.group_id, input.sessionUserId);
    });

    return {
      group_id: group.group_id,
      group_name: group.group_name,
      state: this.getAppState(input.sessionUserId),
    };
  }

  sendHongbao(input: {
    sessionUserId: string;
    groupId?: string;
    totalAmount: number;
    distributionType: DistributionType;
  }): { hongbao_id: string; status: "active"; state: AppState } {
    const user = this.requireUserProfile(input.sessionUserId);
    const groupId = input.groupId ?? user.active_group_id;
    if (!groupId) {
      throw new Error("No active group selected.");
    }
    if (user.active_group_id !== groupId) {
      throw new Error("Group is not active for this user.");
    }

    this.assertMember(groupId, input.sessionUserId);

    const groupMembers = this.listGroupMembers(groupId)
      .map((member) => member.user_id)
      .filter((userId) => userId !== input.sessionUserId)
      .sort((a, b) => a.localeCompare(b));

    if (groupMembers.length === 0) {
      throw new Error("At least one other member is required to send a Hongbao.");
    }

    const totalAmountCents = toCents(input.totalAmount);
    const distributionType = input.distributionType;
    const allocations =
      distributionType === "equal"
        ? computeEqualAllocations(totalAmountCents, groupMembers)
        : distributionType === "random"
          ? computeRandomAllocations(totalAmountCents, groupMembers)
          : {};

    const hongbaoId = randomUUID();
    this.db
      .prepare(
        `INSERT INTO hongbaos (
          hongbao_id,
          group_id,
          sender_id,
          sender_name,
          total_amount_cents,
          distribution_type,
          created_at,
          status,
          recipient_count,
          allocations_json,
          recipient_user_ids_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        hongbaoId,
        groupId,
        input.sessionUserId,
        user.display_name,
        totalAmountCents,
        distributionType,
        nowIso(),
        "active",
        groupMembers.length,
        JSON.stringify(allocations),
        JSON.stringify(groupMembers),
      );

    return {
      hongbao_id: hongbaoId,
      status: "active",
      state: this.getAppState(input.sessionUserId),
    };
  }

  openHongbao(input: {
    sessionUserId: string;
    hongbaoId?: string;
  }): {
    amount_received: number;
    hongbao_status: "active" | "fully_claimed";
    state: AppState;
  } {
    const result = this.withTransaction(() => {
      const user = this.requireUserProfile(input.sessionUserId);
      const activeGroupId = user.active_group_id;
      if (!activeGroupId) {
        throw new Error("No active group selected.");
      }

      const targetHongbaoId =
        input.hongbaoId ?? this.findLatestOpenableHongbao(input.sessionUserId, activeGroupId);

      if (!targetHongbaoId) {
        throw new Error("No open Hongbao available.");
      }

      const hongbao = this.requireHongbao(targetHongbaoId);

      if (user.active_group_id !== hongbao.group_id) {
        throw new Error("Group is not active for this user.");
      }

      this.assertMember(hongbao.group_id, input.sessionUserId);

      if (hongbao.sender_id === input.sessionUserId) {
        throw new Error("Sender cannot open this Hongbao.");
      }

      const existingClaim = this.db
        .prepare(
          `SELECT amount_cents FROM hongbao_claims WHERE hongbao_id = ? AND user_id = ?`,
        )
        .get(hongbao.hongbao_id, input.sessionUserId) as { amount_cents: number } | undefined;

      if (existingClaim) {
        throw new Error("Already claimed");
      }

      let amountCents = 0;
      if (hongbao.distribution_type === "first_click") {
        const hasAnyClaim = this.db
          .prepare(`SELECT 1 FROM hongbao_claims WHERE hongbao_id = ? LIMIT 1`)
          .get(hongbao.hongbao_id) as { 1: number } | undefined;

        if (hongbao.status === "fully_claimed" || hasAnyClaim) {
          throw new Error("Already claimed");
        }

        amountCents = hongbao.total_amount_cents;
        this.db
          .prepare(
            `UPDATE hongbaos SET status = 'fully_claimed' WHERE hongbao_id = ?`,
          )
          .run(hongbao.hongbao_id);
      } else {
        const recipientIds = parseJsonStringArray(hongbao.recipient_user_ids_json);
        if (!recipientIds.includes(input.sessionUserId)) {
          throw new Error("Already claimed");
        }

        const allocations = parseJsonObject(hongbao.allocations_json);
        amountCents = Math.max(0, Math.round(allocations[input.sessionUserId] ?? 0));

        const claimCount = this.db
          .prepare(`SELECT COUNT(*) as count FROM hongbao_claims WHERE hongbao_id = ?`)
          .get(hongbao.hongbao_id) as { count: number };
        const nextCount = claimCount.count + 1;

        if (nextCount >= hongbao.recipient_count) {
          this.db
            .prepare(`UPDATE hongbaos SET status = 'fully_claimed' WHERE hongbao_id = ?`)
            .run(hongbao.hongbao_id);
        }
      }

      this.db
        .prepare(
          `INSERT INTO hongbao_claims (
            hongbao_id,
            user_id,
            display_name,
            amount_cents,
            claimed_at
          ) VALUES (?, ?, ?, ?, ?)`,
        )
        .run(
          hongbao.hongbao_id,
          input.sessionUserId,
          user.display_name,
          amountCents,
          nowIso(),
        );

      const updated = this.requireHongbao(hongbao.hongbao_id);
      return {
        amount_received: fromCents(amountCents),
        hongbao_status: updated.status,
      };
    });

    return {
      ...result,
      state: this.getAppState(input.sessionUserId),
    };
  }

  getWalletSummary(input: {
    sessionUserId: string;
    groupId?: string;
  }): WalletSummary {
    const user = this.requireUserProfile(input.sessionUserId);
    const groupId = input.groupId ?? user.active_group_id;
    if (!groupId) {
      throw new Error("No active group selected.");
    }
    if (user.active_group_id !== groupId) {
      throw new Error("Group is not active for this user.");
    }
    this.assertMember(groupId, input.sessionUserId);

    const totalSent = this.db
      .prepare(
        `SELECT COALESCE(SUM(total_amount_cents), 0) as sum
         FROM hongbaos
         WHERE group_id = ? AND sender_id = ?`,
      )
      .get(groupId, input.sessionUserId) as { sum: number };

    const totalReceived = this.db
      .prepare(
        `SELECT COALESCE(SUM(c.amount_cents), 0) as sum
         FROM hongbao_claims c
         INNER JOIN hongbaos h ON h.hongbao_id = c.hongbao_id
         WHERE h.group_id = ? AND c.user_id = ?`,
      )
      .get(groupId, input.sessionUserId) as { sum: number };

    return {
      total_sent: fromCents(totalSent.sum),
      total_received: fromCents(totalReceived.sum),
      hongbao_history: this.listHongbaos(groupId),
    };
  }

  getGroupHistory(input: {
    sessionUserId: string;
    groupId?: string;
  }): {
    group_id: string;
    group_name: string;
    history: HongbaoView[];
    active_hongbaos: HongbaoView[];
    members: GroupMember[];
    state: AppState;
  } {
    const user = this.requireUserProfile(input.sessionUserId);
    const groupId = input.groupId ?? user.active_group_id;
    if (!groupId) {
      throw new Error("No active group selected.");
    }
    if (user.active_group_id !== groupId) {
      throw new Error("Group is not active for this user.");
    }
    this.assertMember(groupId, input.sessionUserId);

    const group = this.requireGroup(groupId);
    const all = this.listHongbaos(group.group_id);

    return {
      group_id: group.group_id,
      group_name: group.group_name,
      history: all,
      active_hongbaos: all.filter((item) => item.status === "active"),
      members: this.listGroupMembers(group.group_id),
      state: this.getAppState(input.sessionUserId),
    };
  }

  getAppState(sessionUserId: string): AppState {
    const profile = this.db
      .prepare(
        `SELECT user_id, display_name, active_group_id
         FROM user_profiles
         WHERE user_id = ?`,
      )
      .get(sessionUserId) as UserRow | undefined;

    if (!profile) {
      return {
        session_user_id: sessionUserId,
        display_name: null,
        active_group_id: null,
        group: null,
      };
    }

    const activeGroupId = profile.active_group_id;
    if (!activeGroupId) {
      return {
        session_user_id: sessionUserId,
        display_name: profile.display_name,
        active_group_id: null,
        group: null,
      };
    }

    const group = this.requireGroup(activeGroupId);
    const hongbaos = this.listHongbaos(activeGroupId);

    return {
      session_user_id: sessionUserId,
      display_name: profile.display_name,
      active_group_id: activeGroupId,
      group: {
        group_id: group.group_id,
        group_code: group.group_code,
        group_name: group.group_name,
        created_at: group.created_at,
        members: this.listGroupMembers(activeGroupId),
        active_hongbaos: hongbaos.filter((item) => item.status === "active"),
        history: hongbaos,
      },
    };
  }

  private initializeSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS session_users (
        session_key TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_profiles (
        user_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        active_group_id TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (active_group_id) REFERENCES groups(group_id)
      );

      CREATE TABLE IF NOT EXISTS groups (
        group_id TEXT PRIMARY KEY,
        group_code TEXT NOT NULL UNIQUE,
        group_name TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS group_members (
        group_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        display_name TEXT NOT NULL,
        joined_at TEXT NOT NULL,
        PRIMARY KEY (group_id, user_id),
        FOREIGN KEY (group_id) REFERENCES groups(group_id)
      );

      CREATE TABLE IF NOT EXISTS hongbaos (
        hongbao_id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL,
        sender_id TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        total_amount_cents INTEGER NOT NULL,
        distribution_type TEXT NOT NULL,
        created_at TEXT NOT NULL,
        status TEXT NOT NULL,
        recipient_count INTEGER NOT NULL,
        allocations_json TEXT NOT NULL,
        recipient_user_ids_json TEXT NOT NULL,
        FOREIGN KEY (group_id) REFERENCES groups(group_id)
      );

      CREATE TABLE IF NOT EXISTS hongbao_claims (
        hongbao_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        display_name TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        claimed_at TEXT NOT NULL,
        PRIMARY KEY (hongbao_id, user_id),
        FOREIGN KEY (hongbao_id) REFERENCES hongbaos(hongbao_id)
      );

      CREATE INDEX IF NOT EXISTS idx_hongbaos_group_created_at
        ON hongbaos(group_id, created_at DESC);

      CREATE INDEX IF NOT EXISTS idx_claims_hongbao
        ON hongbao_claims(hongbao_id);
    `);
  }

  private createUniqueGroupCode(): string {
    for (let i = 0; i < 20; i += 1) {
      const candidate = makeGroupCode();
      const exists = this.db
        .prepare(`SELECT 1 FROM groups WHERE group_code = ? LIMIT 1`)
        .get(candidate) as { 1: number } | undefined;

      if (!exists) {
        return candidate;
      }
    }

    throw new Error("Could not generate unique group code.");
  }

  private ensureUserProfile(sessionUserId: string, displayName: string): UserRow {
    const normalizedName = displayName.trim();
    if (normalizedName.length === 0) {
      throw new Error("Display name is required.");
    }

    const existing = this.db
      .prepare(
        `SELECT user_id, display_name, active_group_id
         FROM user_profiles
         WHERE user_id = ?`,
      )
      .get(sessionUserId) as UserRow | undefined;

    if (existing) {
      if (existing.display_name !== normalizedName) {
        throw new Error("Display name is immutable for this session.");
      }
      return existing;
    }

    this.db
      .prepare(
        `INSERT INTO user_profiles (user_id, display_name, active_group_id, created_at)
         VALUES (?, ?, NULL, ?)`,
      )
      .run(sessionUserId, normalizedName, nowIso());

    return {
      user_id: sessionUserId,
      display_name: normalizedName,
      active_group_id: null,
    };
  }

  private requireUserProfile(sessionUserId: string): UserRow {
    const row = this.db
      .prepare(
        `SELECT user_id, display_name, active_group_id
         FROM user_profiles
         WHERE user_id = ?`,
      )
      .get(sessionUserId) as UserRow | undefined;

    if (!row) {
      throw new Error("User profile not found. Create or join a group first.");
    }

    return row;
  }

  private requireGroup(groupId: string): GroupRow {
    const row = this.db
      .prepare(
        `SELECT group_id, group_code, group_name, created_at
         FROM groups
         WHERE group_id = ?`,
      )
      .get(groupId) as GroupRow | undefined;

    if (!row) {
      throw new Error("Group not found.");
    }

    return row;
  }

  private requireHongbao(hongbaoId: string): HongbaoRow {
    const row = this.db
      .prepare(
        `SELECT
          hongbao_id,
          group_id,
          sender_id,
          sender_name,
          total_amount_cents,
          distribution_type,
          created_at,
          status,
          recipient_count,
          allocations_json,
          recipient_user_ids_json
         FROM hongbaos
         WHERE hongbao_id = ?`,
      )
      .get(hongbaoId) as HongbaoRow | undefined;

    if (!row) {
      throw new Error("Hongbao not found.");
    }

    return row;
  }

  private assertMember(groupId: string, userId: string): void {
    const row = this.db
      .prepare(
        `SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ? LIMIT 1`,
      )
      .get(groupId, userId) as { 1: number } | undefined;

    if (!row) {
      throw new Error("User is not a member of this group.");
    }
  }

  private listGroupMembers(groupId: string): GroupMember[] {
    const rows = this.db
      .prepare(
        `SELECT user_id, display_name, joined_at
         FROM group_members
         WHERE group_id = ?
         ORDER BY joined_at ASC`,
      )
      .all(groupId) as MemberRow[];

    return rows.map((row) => ({
      user_id: row.user_id,
      display_name: row.display_name,
      joined_at: row.joined_at,
    }));
  }

  private listHongbaos(groupId: string): HongbaoView[] {
    const rows = this.db
      .prepare(
        `SELECT
          hongbao_id,
          group_id,
          sender_id,
          sender_name,
          total_amount_cents,
          distribution_type,
          created_at,
          status,
          recipient_count,
          allocations_json,
          recipient_user_ids_json
         FROM hongbaos
         WHERE group_id = ?
         ORDER BY created_at DESC`,
      )
      .all(groupId) as HongbaoRow[];

    return rows.map((row) => {
      const claims = this.db
        .prepare(
          `SELECT user_id, display_name, amount_cents, claimed_at
           FROM hongbao_claims
           WHERE hongbao_id = ?
           ORDER BY claimed_at ASC`,
        )
        .all(row.hongbao_id) as ClaimRow[];

      return {
        hongbao_id: row.hongbao_id,
        group_id: row.group_id,
        sender_id: row.sender_id,
        sender_name: row.sender_name,
        total_amount: fromCents(row.total_amount_cents),
        distribution_type: row.distribution_type,
        created_at: row.created_at,
        status: row.status,
        recipient_user_ids: parseJsonStringArray(row.recipient_user_ids_json),
        claims: claims.map((claim) => ({
          user_id: claim.user_id,
          display_name: claim.display_name,
          amount_received: fromCents(claim.amount_cents),
          claimed_at: claim.claimed_at,
        })),
      };
    });
  }

  private findLatestOpenableHongbao(userId: string, groupId: string): string | null {
    const rows = this.db
      .prepare(
        `SELECT
          hongbao_id,
          sender_id,
          distribution_type,
          recipient_user_ids_json
         FROM hongbaos
         WHERE group_id = ? AND status = 'active'
         ORDER BY created_at DESC`,
      )
      .all(groupId) as Array<{
      hongbao_id: string;
      sender_id: string;
      distribution_type: DistributionType;
      recipient_user_ids_json: string;
    }>;

    for (const row of rows) {
      if (row.sender_id === userId) {
        continue;
      }

      if (
        row.distribution_type !== "first_click" &&
        !parseJsonStringArray(row.recipient_user_ids_json).includes(userId)
      ) {
        continue;
      }

      const alreadyClaimed = this.db
        .prepare(
          `SELECT 1 FROM hongbao_claims WHERE hongbao_id = ? AND user_id = ? LIMIT 1`,
        )
        .get(row.hongbao_id, userId) as { 1: number } | undefined;

      if (alreadyClaimed) {
        continue;
      }

      return row.hongbao_id;
    }

    return null;
  }

  private withTransaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      this.db.exec("COMMIT");
      return value;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}
