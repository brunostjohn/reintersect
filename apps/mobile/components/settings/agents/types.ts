import type { ModelShareReserve, ProactiveReadSource } from "@reintersect/effect/schema";
import type { ProviderAccount } from "@/components/settings/agents/providerAccounts";

export type AccountShare =
  | { readonly kind: "unavailable" }
  | { readonly kind: "unshared"; readonly workspaceName: string }
  | { readonly kind: "shared"; readonly reservePercent: ModelShareReserve };

export type AccountShareAction = "share" | "changeReserve" | "stopSharing";

export type ShareRequest =
  | { readonly kind: "share"; readonly authId: string | null }
  | {
      readonly kind: "reserve";
      readonly authId: string;
      readonly reservePercent: ModelShareReserve;
    };

export interface ShareArgs {
  readonly authId: string;
  readonly reservePercent: ModelShareReserve;
}

export type PoolOwner =
  | { readonly kind: "workspace" }
  | {
      readonly kind: "shared";
      readonly sharerName: string;
      readonly sharedByMemberId: string;
      readonly reservePercent: ModelShareReserve;
    };

export type PoolStatus =
  | { readonly kind: "ready" }
  | { readonly kind: "limited"; readonly until: number }
  | { readonly kind: "reconnect" };

export type PoolRowAction = "reconnect" | "changeReserve" | "stopSharing" | "remove";

export interface PoolRow {
  readonly id: string;
  readonly account: ProviderAccount;
  readonly owner: PoolOwner;
  readonly status: PoolStatus;
  readonly title: string;
  readonly qualifier: string;
}

export type PoolPhase = "loading" | "failed" | "ready";

export type PoolSectionItem =
  | { readonly kind: "skeleton"; readonly key: string }
  | { readonly kind: "failed"; readonly key: string }
  | { readonly kind: "status"; readonly key: string; readonly text: string }
  | {
      readonly kind: "row";
      readonly key: string;
      readonly row: PoolRow;
      readonly actions: readonly PoolRowAction[];
    }
  | { readonly kind: "add"; readonly key: string; readonly atLimit: boolean }
  | { readonly kind: "share"; readonly key: string };

export interface ProactiveReadTarget {
  readonly source: ProactiveReadSource;
  readonly key: string;
}

export interface ProactiveReadGrant {
  readonly source: string;
  readonly key: string;
  readonly enabled: boolean;
}

export type ProactiveReadGrantsStatus = "loading" | "failed" | "ready";

export interface ProactiveReadGrants {
  readonly rows: readonly ProactiveReadGrant[];
  readonly status: ProactiveReadGrantsStatus;
}

export interface ProactiveReadState {
  readonly target: ProactiveReadTarget;
  readonly enabled: boolean | undefined;
  readonly failed: boolean;
}
