import type { CallDetail } from "@/components/calls/types";

export type DmCall = CallDetail;

export interface DmCallPartnerUser {
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly name?: string | null;
  readonly image?: string | null;
  readonly imageTransformedAt?: number | null;
}

export interface DmCallPartner {
  readonly memberId: string;
  readonly name: string;
  readonly user: DmCallPartnerUser | null;
}

export type DmCallEntrySource = "dm_header" | "dm_ring" | "dm_chat" | "direct";

export interface DmCallEntry {
  readonly skipPreview: boolean;
  readonly source: DmCallEntrySource;
}
