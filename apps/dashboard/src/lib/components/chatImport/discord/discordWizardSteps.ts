import type { ChatImportMethod, ChatImportRow } from "$lib/components/chatImport/types";
import type { DiscordWizardSegment, DiscordWizardStep } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option, pipe } from "effect";

export const DISCORD_BOT_STEPS: ReadonlyArray<DiscordWizardStep> = [
  "connect",
  "circles",
  "people",
  "announce",
  "extras",
  "export",
  "done",
];

export const DISCORD_ARCHIVE_STEPS: ReadonlyArray<DiscordWizardStep> = [
  "connect",
  "circles",
  "people",
  "extras",
  "export",
  "done",
];

const SEGMENT_LABELS: Record<Exclude<DiscordWizardStep, "done" | "partners">, string> = {
  connect: m.chat_import_wizard_step_connect(),
  circles: m.common_labels_circles(),
  people: m.common_labels_people(),
  announce: m.chat_import_wizard_step_announce(),
  extras: m.chat_import_wizard_step_extras(),
  export: m.chat_import_wizard_step_history(),
};

export const discordSteps = (source: ChatImportMethod) =>
  source === "export" ? DISCORD_ARCHIVE_STEPS : DISCORD_BOT_STEPS;

export const discordSegments = (source: ChatImportMethod) =>
  Array.filterMap(
    discordSteps(source),
    (step): Option.Option<DiscordWizardSegment> =>
      step === "done" || step === "partners"
        ? Option.none()
        : Option.some({ step, label: SEGMENT_LABELS[step] }),
  );

export const discordSegmentPosition = (
  segments: ReadonlyArray<DiscordWizardSegment>,
  step: DiscordWizardStep,
) =>
  step === "done"
    ? segments.length - 1
    : Option.getOrElse(
        Array.findFirstIndex(segments, (segment) => segment.step === step),
        () => 0,
      );

export const parseDiscordStep = (steps: ReadonlyArray<DiscordWizardStep>, value: string | null) =>
  Array.findFirst(steps, (step) => step === value);

interface ClampStepOptions {
  readonly steps: ReadonlyArray<DiscordWizardStep>;
  readonly requested: Option.Option<DiscordWizardStep>;
  readonly rowStep: DiscordWizardStep;
}

export const clampDiscordStep = ({ steps, requested, rowStep }: ClampStepOptions) =>
  pipe(
    requested,
    Option.filter((step) => steps.indexOf(step) <= steps.indexOf(rowStep)),
    Option.getOrElse(() => rowStep),
  );

export const previousDiscordStep = (
  steps: ReadonlyArray<DiscordWizardStep>,
  step: DiscordWizardStep,
) => Array.get(steps, steps.indexOf(step) - 1);

export const nextDiscordStep = (steps: ReadonlyArray<DiscordWizardStep>, step: DiscordWizardStep) =>
  Array.get(steps, steps.indexOf(step) + 1);

export const discordResumeStep = (row: ChatImportRow | null | undefined) => {
  if (!row) return "connect";
  if (row.status === "failed" && row.failedStage === "circles") return "circles";

  const steps = discordSteps(row.source);

  return pipe(
    Array.drop(DISCORD_BOT_STEPS, DISCORD_BOT_STEPS.indexOf(row.wizardStep)),
    Array.findFirst((step) => Array.contains(steps, step)),
    Option.getOrElse(() => row.wizardStep),
  );
};

export const discordRowOf = (row: ChatImportRow | null | undefined) =>
  row?.provider === "slack" ? null : row;

export const slackImportInProgress = (row: ChatImportRow | null | undefined) =>
  row?.provider === "slack" && row.status !== "completed" && row.wizardStep !== "connect";
