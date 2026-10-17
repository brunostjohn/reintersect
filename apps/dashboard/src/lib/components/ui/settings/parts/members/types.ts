import type { MemberStatusSource } from "$lib/presence/types";

export interface MemberRowUser {
  readonly email: string;
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly name?: string | null;
  readonly image?: string | null;
  readonly imageTransformedAt?: number | null;
}

export interface MemberRowRemoval {
  readonly label: string;
  readonly onremove: () => void;
}

export type { MemberStatusSource };
