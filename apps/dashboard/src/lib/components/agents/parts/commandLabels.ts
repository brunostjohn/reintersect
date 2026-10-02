import type { CommandOutput, CommandStatus } from "./codingActivity";
import type { CodingLabelSegment } from "./codingLabels";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";
import { subjectSegment, textSegment } from "./codingLabels";
import { commandLabel } from "./commandLabel";
import { ELLIPSIS } from "./sentence";

interface CommandElapsedOptions {
  readonly output: CommandOutput;
  readonly nowMs: number;
}

interface CommandLabelOptions {
  readonly output: CommandOutput;
  readonly elapsed: string | undefined;
}

const STREAMED_STATUSES: Readonly<Record<string, CommandStatus>> = {
  Completed: "completed",
  Failed: "failed",
  Cancelled: "cancelled",
  TimedOut: "timedOut",
  OutputLimitExceeded: "outputLimitExceeded",
  Lost: "lost",
  Queued: "queued",
};

export const streamedCommandStatus = (status: string) => STREAMED_STATUSES[status] ?? "running";

export const commandElapsedMs = ({ output, nowMs }: CommandElapsedOptions) => {
  const startedAt = Date.parse(output.startedAt);

  if (!(Number.isFinite(startedAt) && startedAt > 0)) return;

  const finishedAt = output.finishedAt ? Date.parse(output.finishedAt) : nowMs;

  return Math.max(0, finishedAt - startedAt);
};

const settledTail = (elapsed: string | undefined, describe: (elapsed: string) => string) =>
  textSegment(elapsed === undefined ? "." : describe(elapsed));

const runningTail = (elapsed: string | undefined) =>
  elapsed === undefined
    ? ELLIPSIS
    : `${m.agents_activity_command_running_for({ elapsed })}${ELLIPSIS}`;

export const commandLabelParts = ({ output, elapsed }: CommandLabelOptions) => {
  const subject = subjectSegment(commandLabel(output.command));
  const after = settledTail(elapsed, (value) =>
    m.agents_activity_command_after({ elapsed: value }),
  );
  const sentence = (lead: string, tail: CodingLabelSegment): CodingLabelSegment[] => [
    textSegment(lead),
    subject,
    tail,
  ];

  return Match.value(output.status).pipe(
    Match.when(Match.is("queued", "running"), () =>
      sentence(m.agents_activity_command_running_lead(), textSegment(runningTail(elapsed))),
    ),
    Match.when("completed", () =>
      sentence(
        m.agents_activity_command_ran_lead(),
        settledTail(elapsed, (value) => m.agents_activity_command_ran_in({ elapsed: value })),
      ),
    ),
    Match.when("failed", () => sentence(m.agents_activity_command_failed_lead(), after)),
    Match.when("cancelled", () => sentence(m.agents_activity_command_stopped_lead(), after)),
    Match.when("timedOut", () => sentence(m.agents_activity_command_timed_out_lead(), after)),
    Match.when("lost", () => sentence(m.agents_activity_command_lost_lead(), after)),
    Match.when("outputLimitExceeded", () =>
      sentence(
        m.agents_activity_command_stopped_lead(),
        textSegment(m.agents_activity_command_after_output_limit()),
      ),
    ),
    Match.exhaustive,
  );
};
