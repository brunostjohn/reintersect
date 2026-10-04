import type { SlackImportRow } from "$lib/components/slackImport/types";

export type PartnerAvailability = "offered" | "shares" | "folded" | "left";

export type ConnectNote = Exclude<PartnerAvailability, "offered">;

export type PartnerSource = Pick<SlackImportRow, "channels" | "groups" | "sharedTeams">;

export interface PartnerIdentity {
  readonly teamId: string;
  readonly name: string | null;
  readonly iconUrl: string | null;
  readonly others: number;
}

export interface PartnerCircle {
  readonly name: string;
  readonly emoji: string;
  readonly teamId: string | null;
}

export interface PartnerChannel {
  readonly id: string;
  readonly name: string;
  readonly partner: PartnerIdentity;
  readonly circle: PartnerCircle | null;
  readonly availability: PartnerAvailability;
  readonly connected: boolean;
  readonly invitePostedAt: number | null;
}
