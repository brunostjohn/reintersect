import { Effect, Layer } from "effect";
import { withDiscordContentPrivacy } from "#ai/discordPrivacy";
import { failCircleAgentRunReport, runCircleAgentRunReport } from "#circleAgent/runReport/run";
import { CircleAgentWritesLive } from "#circleAgent/turnOutcomeTypes";
import { CircleAgentTurnStepsLive } from "#circleAgent/turnSteps";
import { CircleAgentRunReportDefinition } from "#jobDefinitions/circleAgentRunReport";
import { implementJob } from "#lib/jobs/index";

const CircleAgentRunReportLive = Layer.mergeAll(CircleAgentWritesLive, CircleAgentTurnStepsLive);

export const CircleAgentRunReport = implementJob(CircleAgentRunReportDefinition, {
  run: Effect.fn("jobs.circleAgentRunReport")((payload) =>
    runCircleAgentRunReport(payload).pipe(
      Effect.provide(CircleAgentRunReportLive),
      withDiscordContentPrivacy([payload.postId]),
    ),
  ),
  onFinalFailure: failCircleAgentRunReport,
});
