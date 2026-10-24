import type { Snippet } from "svelte";
import type { ProviderRow } from "./providerRow";

export type AccountMeters = "bars" | "text";

export interface AccountIdentity {
  readonly accountName: string;
  readonly kindLabel: string | null;
  readonly accessibleName: string;
}

export interface AccountRowSlot {
  readonly row: ProviderRow;
  readonly meters: AccountMeters;
  readonly isNext: boolean;
  readonly heading?: Snippet;
}
