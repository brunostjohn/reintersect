import type { QueryResultDetails } from "@reintersect/database/zero";
import type { CircleAgentLevel } from "@reintersect/effect/schema";
import { effectiveCircleAgentLevel } from "@reintersect/effect/schema/circleAgentLevel";

export interface CircleAgentLevelInput {
  readonly stored: CircleAgentLevel | null;
  readonly visibility: "public" | "private";
  readonly external: boolean;
  readonly connected: boolean;
}

export type CircleAgentLevelNote = "externalOnly" | "adminsOnly";

export interface CircleAgentLevelCircle {
  readonly id: string;
  readonly agentLevel?: CircleAgentLevel | null;
  readonly visibility: "public" | "private";
  readonly external: boolean;
  readonly connectPeer?: object | null;
}

export interface PoolStatusSnapshot {
  readonly claudeUsable: boolean;
  readonly codexUsable: boolean;
}

export type CircleAgentLevelState =
  | { readonly kind: "pending" }
  | { readonly kind: "hidden" }
  | {
      readonly kind: "ready";
      readonly teamId: string;
      readonly level: CircleAgentLevelInput;
      readonly canEdit: boolean;
      readonly needsSubscription: boolean;
    };

const PENDING: CircleAgentLevelState = { kind: "pending" };

const HIDDEN: CircleAgentLevelState = { kind: "hidden" };

export interface CircleAgentLevelStateOptions {
  readonly flag: { readonly enabled: boolean; readonly resolved: boolean };
  readonly circle: CircleAgentLevelCircle | undefined;
  readonly canManage: boolean;
  readonly roleSettled: boolean;
  readonly pool: {
    readonly row: PoolStatusSnapshot | undefined;
    readonly details: QueryResultDetails["type"];
  };
}

export const circleAgentLevelState = ({
  flag,
  circle,
  canManage,
  roleSettled,
  pool,
}: CircleAgentLevelStateOptions): CircleAgentLevelState => {
  if (!flag.resolved || circle === undefined) return PENDING;
  if (!flag.enabled) return HIDDEN;
  if (!roleSettled || (pool.row === undefined && pool.details === "unknown")) return PENDING;

  return {
    kind: "ready",
    teamId: circle.id,
    level: {
      stored: circle.agentLevel ?? null,
      visibility: circle.visibility,
      external: circle.external,
      connected: circle.connectPeer != null,
    },
    canEdit: canManage,
    needsSubscription:
      pool.details !== "error" && pool.row?.claudeUsable !== true && pool.row?.codexUsable !== true,
  };
};

const levelNote = (locked: boolean, canEdit: boolean): CircleAgentLevelNote | null => {
  if (locked) return "externalOnly";
  if (!canEdit) return "adminsOnly";

  return null;
};

export interface CircleAgentLevelViewOptions {
  readonly level: CircleAgentLevelInput;
  readonly canEdit: boolean;
  readonly needsSubscription: boolean;
}

export const circleAgentLevelView = ({
  level,
  canEdit,
  needsSubscription,
}: CircleAgentLevelViewOptions) => {
  const locked = level.external || level.connected;
  const current = effectiveCircleAgentLevel(level);

  return {
    current,
    editable: canEdit && !locked,
    note: levelNote(locked, canEdit),
    showsGap: needsSubscription && current !== "mentions",
  };
};
