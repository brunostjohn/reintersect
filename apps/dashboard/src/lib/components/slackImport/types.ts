import type {
  AnnounceSlackImportPayload,
  BeginSlackImportSuccess,
  ConfirmSlackImportOptionsPayload,
  InviteSlackPeoplePayload,
} from "@reintersect/backend/client";
import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { ConfirmSlackCirclesArgsSchema } from "@reintersect/zero/mutations";
import type { SlackImportActions } from "./slackImportActions.svelte";
import type { SlackImportState } from "./useSlackImport.svelte";

export type SlackWizardStep =
  | "connect"
  | "circles"
  | "partners"
  | "people"
  | "announce"
  | "extras"
  | "export"
  | "done";

export type SlackImportRow = NonNullable<QueryResultType<typeof queries.slackImports.current>>;

export type SlackImportGroupRow = SlackImportRow["groups"][number];

export type SlackImportChannelRow = SlackImportRow["channels"][number];

export type SlackImportExportPartRow = SlackImportRow["exportParts"][number];

export type SlackImportSharedTeamRow = SlackImportRow["sharedTeams"][number];

export type SlackImportLatestRow = NonNullable<QueryResultType<typeof queries.slackImports.latest>>;

export type SlackImportHistoryRow = QueryResultType<typeof queries.slackImports.history>[number];

export type SlackImportPersonRow = QueryResultType<typeof queries.slackImports.people>[number];

export type SlackImportMethod = "oauth" | "export";

export interface BeginSlackImportOptions {
  readonly method: SlackImportMethod;
  readonly returnTo?: string;
}

export interface StartOverOptions extends BeginSlackImportOptions {
  readonly importId: string;
}

export type StartedSlackImport = typeof BeginSlackImportSuccess.Type;

export type CirclesConfirmation = Omit<typeof ConfirmSlackCirclesArgsSchema.Encoded, "importId">;

export type InvitePeopleOptions = Omit<typeof InviteSlackPeoplePayload.Type, "importId">;

export type AnnounceOptions = Omit<typeof AnnounceSlackImportPayload.Type, "importId">;

export type AnnounceRequest = AnnounceOptions & {
  readonly partnerLabels: ReadonlyMap<string, string>;
};

export type ImportOptions = Omit<typeof ConfirmSlackImportOptionsPayload.Type, "importId">;

export interface KeepExportChoice {
  readonly importId: string;
  readonly keepExport: boolean;
}

export type SlackImportActionName =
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
      readonly proposalStatus: SlackImportRow["proposalStatus"];
      readonly source: SlackImportMethod;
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
  readonly step: SlackWizardStep;
  readonly label: string;
}

export interface SlackStepPanelProps {
  importState: SlackImportState;
  actions: SlackImportActions;
  onBack: () => void;
}

export interface SlackReviewableStepPanelProps extends SlackStepPanelProps {
  reviewing: boolean;
  onContinue: () => void;
}

export interface SlackReviewLatch {
  readonly screen: SlackWizardStep;
  readonly reviewing: boolean;
}
