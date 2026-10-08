import type { AgentCodingPreviewState, AgentCodingSandboxState } from "@reintersect/database/zero";
import type { PreviewPresentationKind, PreviewTone } from "./types";

const IDLE_SANDBOX_STATES: ReadonlyArray<AgentCodingSandboxState> = [
  "Stopped",
  "Stopping",
  "Expired",
];
const IDLE_PREVIEW_STATES: ReadonlyArray<AgentCodingPreviewState> = ["Stopped", "Unavailable"];

export interface PreviewRowView {
  readonly state: AgentCodingPreviewState;
  readonly sandbox?: { readonly state: AgentCodingSandboxState } | undefined;
}

interface PreviewPresentationOptions {
  readonly row: PreviewRowView | undefined;
  readonly loading: boolean;
}

export const previewPresentation = ({
  row,
  loading,
}: PreviewPresentationOptions): PreviewPresentationKind => {
  if (loading) return "link";
  if (row === undefined) return "unavailable";

  const sandboxState = row.sandbox?.state;

  if (
    (sandboxState !== undefined && IDLE_SANDBOX_STATES.includes(sandboxState)) ||
    IDLE_PREVIEW_STATES.includes(row.state)
  ) {
    return "idle";
  }

  if (row.state === "WaitingForServer") return "waiting";
  if (row.state === "Active" && sandboxState === "Running") return "live";

  return "link";
};

const PREVIEW_TONES: Readonly<Record<PreviewPresentationKind, PreviewTone>> = {
  link: "idle",
  live: "live",
  waiting: "working",
  idle: "idle",
  unavailable: "idle",
};

export const previewTone = (kind: PreviewPresentationKind) => PREVIEW_TONES[kind];

export const PREVIEW_DOT_CLASS: Readonly<Record<PreviewTone, string>> = {
  idle: "bg-muted-foreground/40",
  live: "bg-brand-600 dark:bg-brand-300",
  working: "bg-muted-foreground/70",
};
