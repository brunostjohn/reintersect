import type { AgentCodingPreviewState, AgentCodingSandboxState } from "@reintersect/database/zero";
import { m } from "@reintersect/copy/messages";

const IDLE_SANDBOX_STATES: readonly AgentCodingSandboxState[] = ["Stopped", "Stopping", "Expired"];
const IDLE_PREVIEW_STATES: readonly AgentCodingPreviewState[] = ["Stopped", "Unavailable"];

interface PreviewSandboxView {
  readonly state: AgentCodingSandboxState;
}

export interface PreviewRowView {
  readonly state: AgentCodingPreviewState;
  readonly sandbox?: PreviewSandboxView | undefined;
}

const PLAIN_LINK = { kind: "link" } as const;
const LIVE = { kind: "live" } as const;
const UNAVAILABLE = { kind: "unavailable", message: m.agents_mdx_preview_unavailable() } as const;
const IDLE = { kind: "idle", message: m.agents_mdx_preview_idle() } as const;
const WAITING = { kind: "waiting", message: m.agents_mdx_preview_waiting() } as const;

interface PreviewPresentationOptions {
  readonly row: PreviewRowView | undefined;
  readonly loading: boolean;
}

export const previewPresentation = ({ row, loading }: PreviewPresentationOptions) => {
  if (loading) return PLAIN_LINK;
  if (row === undefined) return UNAVAILABLE;

  const sandboxState = row.sandbox?.state;

  if (
    (sandboxState !== undefined && IDLE_SANDBOX_STATES.includes(sandboxState)) ||
    IDLE_PREVIEW_STATES.includes(row.state)
  ) {
    return IDLE;
  }

  if (row.state === "WaitingForServer") return WAITING;
  if (row.state === "Active" && sandboxState === "Running") return LIVE;

  return PLAIN_LINK;
};

export type PreviewPresentation = ReturnType<typeof previewPresentation>;

export type PreviewTone = "idle" | "live" | "working";

export const PREVIEW_DOT_CLASS: Record<PreviewTone, string> = {
  idle: "bg-muted-foreground/40",
  live: "bg-brand-600 dark:bg-brand-300",
  working: "bg-muted-foreground/70 motion-safe:animate-pulse",
};

const PREVIEW_TONES: Record<PreviewPresentation["kind"], PreviewTone> = {
  link: "idle",
  live: "live",
  waiting: "working",
  idle: "idle",
  unavailable: "idle",
};

export const previewTone = ({ kind }: PreviewPresentation) => PREVIEW_TONES[kind];
