import type { ModelProvider } from "@reintersect/database";
import type { HashSet, Option } from "effect";
import type { ModelAccountOwnerKind } from "#schema/modelPool";
import type { CredentialOwner, ModelAccount } from "#types/modelAuth";

export type PoolAccountKind = Exclude<ModelAccountOwnerKind, "member">;

export interface WorkspacePoolEntry {
  readonly owner: CredentialOwner;
  readonly kind: PoolAccountKind;
  readonly authId: string;
  readonly provider: ModelProvider;
  readonly reservePercent: Option.Option<number>;
  readonly account: ModelAccount;
}

export interface PoolAccountSelection {
  readonly owner: CredentialOwner;
  readonly accountId: string;
  readonly kind: PoolAccountKind;
}

export interface ReadWorkspacePoolOptions {
  readonly organizationId: string;
  readonly provider?: ModelProvider;
}

export interface SelectPoolAccountsOptions {
  readonly organizationId: string;
  readonly provider: ModelProvider;
  readonly family: Option.Option<string>;
  readonly exclude?: HashSet.HashSet<string>;
}

export interface RankPoolAccountsOptions {
  readonly entries: readonly WorkspacePoolEntry[];
  readonly now: Date;
  readonly family: Option.Option<string>;
  readonly exclude: HashSet.HashSet<string>;
}

export interface ValidatePoolModelSelectionOptions {
  readonly organizationId: string;
  readonly provider: ModelProvider;
  readonly modelId: string;
}
