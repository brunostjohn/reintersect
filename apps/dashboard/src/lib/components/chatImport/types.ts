import type {
  AnnounceChatImportPayload,
  BeginChatImportSuccess,
  ConfirmChatImportOptionsPayload,
  InviteChatImportPeoplePayload,
} from "@reintersect/backend/client";
import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { ConfirmSlackCirclesArgsSchema } from "@reintersect/zero/mutations";
import type { ChatImportActions } from "./chatImportActions.svelte";
import type { ChatImportState } from "./useChatImport.svelte";

export type ChatImportWizardStep =
  | "connect"
  | "circles"
  | "partners"
  | "people"
  | "announce"
  | "extras"
  | "export"
  | "done";

export type ChatImportRow = NonNullable<QueryResultType<typeof queries.chatImports.current>>;

export type ChatImportProvider = ChatImportRow["provider"];

export type ChatImportGroupRow = ChatImportRow["groups"][number];

export type ChatImportChannelRow = ChatImportRow["channels"][number];

export type ChatImportExportPartRow = ChatImportRow["exportParts"][number];

export type ChatImportSharedTeamRow = ChatImportRow["sharedTeams"][number];

export type ChatImportLatestRow = NonNullable<QueryResultType<typeof queries.chatImports.latest>>;

export type ChatImportHistoryRow = QueryResultType<typeof queries.chatImports.history>[number];

export type ChatImportPersonRow = QueryResultType<typeof queries.chatImports.people>[number];

export type ChatImportMethod = "oauth" | "export";

export interface BeginChatImportOptions {
  readonly method: ChatImportMethod;
  readonly returnTo?: string;
}

export interface StartOverOptions extends BeginChatImportOptions {
  readonly importId: string;
}

export interface ReplaceImportOptions extends BeginChatImportOptions {
  readonly provider: ChatImportProvider;
}

export type StartedChatImport = typeof BeginChatImportSuccess.Type;

export type CirclesConfirmation = Omit<typeof ConfirmSlackCirclesArgsSchema.Encoded, "importId">;

export type InvitePeopleOptions = Omit<typeof InviteChatImportPeoplePayload.Type, "importId">;

export type AnnounceOptions = Omit<typeof AnnounceChatImportPayload.Type, "importId">;

export type AnnounceRequest = AnnounceOptions & {
  readonly partnerLabels: ReadonlyMap<string, string>;
};

export type ImportOptions = Omit<typeof ConfirmChatImportOptionsPayload.Type, "importId">;

export interface KeepExportChoice {
  readonly importId: string;
  readonly keepExport: boolean;
}

export type ChatImportActionName =
  | "begin"
  | "completeOAuth"
  | "confirmCircles"
  | "invitePeople"
  | "announce"
  | "confirmOptions"
  | "retryProposal"
  | "retry"
  | "cancel"
  | "dismiss"
  | "startOver"
  | "restart"
  | "setKeepExport";

export type SlackConnectFailure =
  | "denied"
  | "expired"
  | "enterpriseUnsupported"
  | "scopeMissing"
  | "mismatch"
  | "failed";

export type ConnectView =
  | { readonly kind: "idle" }
  | { readonly kind: "redirecting" }
  | {
      readonly kind: "working";
      readonly organizationId: string | null;
      readonly teamName: string | null;
      readonly teamIconUrl: string | null;
      readonly channelCount: number;
      readonly personCount: number;
      readonly proposalStatus: ChatImportRow["proposalStatus"];
      readonly source: ChatImportMethod;
      readonly activitySwept: boolean;
    }
  | {
      readonly kind: "connected";
      readonly organizationId: string;
      readonly teamName: string | null;
      readonly teamIconUrl: string | null;
    }
  | { readonly kind: "export"; readonly importId: string }
  | { readonly kind: "failed"; readonly failure: SlackConnectFailure };

export interface SlackWizardSegment {
  readonly step: ChatImportWizardStep;
  readonly label: string;
}

export interface ChatImportStepPanelProps {
  importState: ChatImportState;
  actions: ChatImportActions;
  onBack: () => void;
}

export interface ChatImportReviewableStepPanelProps extends ChatImportStepPanelProps {
  reviewing: boolean;
  onContinue: () => void;
}

export interface ChatImportReviewLatch {
  readonly screen: ChatImportWizardStep;
  readonly reviewing: boolean;
}
