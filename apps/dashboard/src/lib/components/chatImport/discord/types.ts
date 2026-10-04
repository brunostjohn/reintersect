import type {
  AllowDiscordPeoplePayload,
  AnnounceDiscordImportPayload,
  ConfirmDiscordPeoplePayload,
  UpdateDiscordJoinLinkPayload,
} from "@reintersect/backend/client";
import type {
  ChatImportMethod,
  ChatImportRow,
  ChatImportWizardStep,
} from "$lib/components/chatImport/types";

export type DiscordActionName =
  | "beginDiscord"
  | "completeDiscordInstall"
  | "reconnectDiscord"
  | "confirmDiscordPeople"
  | "announceDiscord"
  | "skipDiscordAnnouncement"
  | "updateDiscordJoinLink"
  | "allowDiscordPeople"
  | "startOverDiscord"
  | "restartDiscord";

export type ConfirmDiscordPeopleOptions = typeof ConfirmDiscordPeoplePayload.Type;

export type AnnounceDiscordOptions = typeof AnnounceDiscordImportPayload.Type;

export type DiscordAnnounceFailure = "missingAccess" | "channelGone" | "failed";

export type UpdateDiscordJoinLinkOptions = typeof UpdateDiscordJoinLinkPayload.Type;

export type AllowDiscordPeopleOptions = typeof AllowDiscordPeoplePayload.Type;

export interface DiscordBeginRequest {
  readonly source: ChatImportMethod;
  readonly returnTo?: string;
}

export interface DiscordReplaceRequest extends DiscordBeginRequest {
  readonly importId: string;
}

export interface DiscordReconnectRequest {
  readonly importId: string;
  readonly returnTo?: string;
}

export type DiscordWizardStep = ChatImportWizardStep;

export type DiscordStepNavigation = "push" | "replace";

export interface DiscordWizardSegment {
  readonly step: DiscordWizardStep;
  readonly label: string;
}

export type DiscordConnectFailure =
  | "denied"
  | "expired"
  | "missingPermissions"
  | "botRemoved"
  | "snapshot"
  | "failed";

export type DiscordExportFailure = "markdownRendered" | "invalid" | "failed";

export type DiscordRecovery =
  | { readonly kind: "begin" }
  | { readonly kind: "reconnect"; readonly importId: string }
  | { readonly kind: "retry"; readonly importId: string };

export interface DiscordServerMark {
  readonly organizationId: string | null;
  readonly name: string | null;
  readonly iconUrl: string | null;
}

export interface DiscordSnapshotProgress {
  readonly channelCount: number;
  readonly forumCount: number;
  readonly personCount: number;
  readonly proposalStatus: ChatImportRow["proposalStatus"];
}

export type DiscordConnectView =
  | { readonly kind: "idle" }
  | { readonly kind: "redirecting" }
  | ({ readonly kind: "working"; readonly server: DiscordServerMark } & DiscordSnapshotProgress)
  | { readonly kind: "connected"; readonly server: DiscordServerMark }
  | {
      readonly kind: "export";
      readonly importId: string;
      readonly failure: DiscordExportFailure | null;
    }
  | {
      readonly kind: "failed";
      readonly failure: DiscordConnectFailure;
      readonly serverName: string | null;
      readonly recovery: DiscordRecovery;
    };
