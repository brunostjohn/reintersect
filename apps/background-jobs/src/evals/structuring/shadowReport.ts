import type { ShadowReportOptions } from "#evals/structuring/types";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { LivePrismaLayer } from "@reintersect/effect/services";
import { Clock, Console, Duration, Effect, Layer, Option } from "effect";
import { suiteDirectory, timestampedName, writeRunArtifact } from "#evals/structuring/artifacts";
import { loadShadowReportInput } from "#evals/structuring/shadowReportLoad";
import { renderShadowReport } from "#evals/structuring/shadowReportRender";
import { buildShadowReport } from "#evals/structuring/shadowReportScore";

export const ShadowReportDatabaseLive = PrismaService.Default.pipe(Layer.provide(LivePrismaLayer));

const DEFAULT_LOOKBACK = Duration.days(7);

export const runShadowReport = Effect.fn("evals.structuring.shadowReport.run")(function* (
  options: ShadowReportOptions,
) {
  const nowMs = yield* Clock.currentTimeMillis;
  const since = Option.getOrElse(options.since, () =>
    new Date(nowMs - Duration.toMillis(DEFAULT_LOOKBACK)).toISOString().slice(0, 10),
  );
  const input = yield* loadShadowReportInput({ ...options, since });
  const report = buildShadowReport(input);
  const until = Option.getOrElse(options.until, () => "now");
  const name = yield* timestampedName("shadow-report");
  const directory = Option.getOrElse(
    options.out,
    () => `${suiteDirectory("shadow-report")}/${name}`,
  );
  const artifact = yield* writeRunArtifact({
    directory,
    artifact: {
      mode: "structuring-shadow-report",
      identity: {
        since,
        until,
        teamId: Option.getOrNull(options.teamId),
        organizationId: Option.getOrNull(options.organizationId),
        contract: STRUCTURING_CONTRACT_VERSION,
      },
      report,
    },
  });

  yield* Console.log(
    `${renderShadowReport(`structuring shadow report (${since} to ${until})`, report)}\nartifact ${artifact}`,
  );
});
