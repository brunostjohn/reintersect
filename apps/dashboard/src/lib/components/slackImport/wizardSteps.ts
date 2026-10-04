import type {
  ConnectView,
  SlackConnectFailure,
  SlackImportRow,
  SlackWizardSegment,
  SlackWizardStep,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, pipe, Record } from "effect";

export const SLACK_WIZARD_STEPS = [
  "connect",
  "circles",
  "partners",
  "people",
  "announce",
  "extras",
  "export",
  "done",
] as const satisfies readonly SlackWizardStep[];

export const SLACK_WIZARD_SEGMENTS = [
  { step: "connect", label: m.slack_import_wizard_step_connect() },
  { step: "circles", label: m.common_labels_circles() },
  { step: "people", label: m.common_labels_people() },
  { step: "announce", label: m.slack_import_wizard_step_announce() },
  { step: "extras", label: m.slack_import_wizard_step_extras() },
  { step: "export", label: m.slack_import_wizard_step_history() },
] as const satisfies readonly SlackWizardSegment[];

const CONNECT_FAILURE_PARAMS: Record.ReadonlyRecord<string, SlackConnectFailure> = {
  denied: "denied",
  expired: "expired",
  enterprise_unsupported: "enterpriseUnsupported",
  scope_missing: "scopeMissing",
  failed: "failed",
};

const WORKING_TRACK_STATUSES = ["queued", "running"] as const;

const EARLY_FAILED_STAGES = ["oauth", "snapshot"] as const;

export const stepIndex = (step: SlackWizardStep) => SLACK_WIZARD_STEPS.indexOf(step);

export const parseWizardStep = (value: string | null) =>
  Array.findFirst(SLACK_WIZARD_STEPS, (step) => step === value);

export const clampStep = (urlStep: Option.Option<SlackWizardStep>, rowStep: SlackWizardStep) =>
  pipe(
    urlStep,
    Option.filter((step) => stepIndex(step) <= stepIndex(rowStep)),
    Option.getOrElse(() => rowStep),
  );

const visitable = (partners: boolean) => (step: SlackWizardStep) => partners || step !== "partners";

export const previousStep = (step: SlackWizardStep, partners: boolean) =>
  Array.findLast(Array.take(SLACK_WIZARD_STEPS, stepIndex(step)), visitable(partners));

export const nextStep = (step: SlackWizardStep, partners: boolean) =>
  Array.findFirst(Array.drop(SLACK_WIZARD_STEPS, stepIndex(step) + 1), visitable(partners));

const segmentStep = (step: SlackWizardStep) => (step === "partners" ? "circles" : step);

export const wizardSegment = (step: SlackWizardStep) =>
  Array.findFirst(SLACK_WIZARD_SEGMENTS, (segment) => segment.step === segmentStep(step));

export const segmentPosition = (step: SlackWizardStep) =>
  Option.getOrElse(
    Array.findFirstIndex(SLACK_WIZARD_SEGMENTS, (segment) => segment.step === segmentStep(step)),
    () => SLACK_WIZARD_SEGMENTS.length - 1,
  );

export const parseConnectFailure = (value: string | null) =>
  pipe(
    Option.fromNullable(value),
    Option.flatMap((param) => Record.get(CONNECT_FAILURE_PARAMS, param)),
  );

export const failureFromErrorTag = (tag: string) =>
  Match.value(tag).pipe(
    Match.when("SlackOAuthHandoffInvalidError", () => "expired" as const),
    Match.when("SlackImportWorkspaceMismatchError", () => "mismatch" as const),
    Match.orElse(() => "failed" as const),
  );

const isWorking = (status: string) =>
  Array.some(WORKING_TRACK_STATUSES, (working) => working === status);

const failedEarly = (row: SlackImportRow) =>
  row.snapshotStatus === "failed" ||
  (row.status === "failed" &&
    Array.some(EARLY_FAILED_STAGES, (stage) => stage === row.failedStage));

export const circlesCreationFailed = ({
  status,
  failedStage,
}: Pick<SlackImportRow, "status" | "failedStage">) =>
  status === "failed" && failedStage === "circles";

export const resumeStep = (row: SlackImportRow | null | undefined) => {
  if (!row) return "connect" as const;

  return circlesCreationFailed(row) && row.wizardStep !== "partners"
    ? ("circles" as const)
    : row.wizardStep;
};

const workingView = (row: SlackImportRow | null | undefined): ConnectView => ({
  kind: "working",
  organizationId: row?.organizationId ?? null,
  teamName: row?.slackTeamName ?? null,
  teamIconUrl: row?.slackTeamIconUrl ?? null,
  channelCount: row?.channelCount ?? 0,
  personCount: row?.personCount ?? 0,
  proposalStatus: row?.proposalStatus ?? "idle",
  source: row?.source ?? "oauth",
  activitySwept: Boolean(row?.activitySweptAt),
});

interface ConnectViewOptions {
  readonly row: SlackImportRow | null | undefined;
  readonly failure: Option.Option<SlackConnectFailure>;
  readonly redirecting: boolean;
  readonly completing: boolean;
  readonly exportImportId: Option.Option<string>;
}

export const connectView = ({
  row,
  failure,
  redirecting,
  completing,
  exportImportId,
}: ConnectViewOptions): ConnectView => {
  if (redirecting) return { kind: "redirecting" };
  if (completing || (row && isWorking(row.snapshotStatus))) return workingView(row);

  const exportId = Option.orElse(exportImportId, () =>
    Option.fromNullable(row?.source === "export" ? row.id : undefined),
  );
  if (Option.isSome(exportId)) return { kind: "export", importId: exportId.value };
  if (row && failedEarly(row)) return { kind: "failed", failure: "failed" };
  if (Option.isSome(failure)) return { kind: "failed", failure: failure.value };
  if (row?.connectedAt) {
    return {
      kind: "connected",
      organizationId: row.organizationId,
      teamName: row.slackTeamName,
      teamIconUrl: row.slackTeamIconUrl,
    };
  }

  return { kind: "idle" };
};
