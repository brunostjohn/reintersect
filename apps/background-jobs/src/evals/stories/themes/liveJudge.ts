import type { ThemeJudgeRequest } from "#evals/stories/themes/types";
import type { JudgeDuplicatesOptions } from "#stories/themes/dedupeJudge";
import { Effect, Either } from "effect";
import { judgeDuplicates } from "#stories/themes/dedupeJudge";
import { judgeThemes } from "#stories/themes/judge";

export const liveThemeJudgeStage = {
  name: "live" as const,
  judge: (request: ThemeJudgeRequest) =>
    judgeThemes(request).pipe(
      Effect.map(({ clusters, costUsd, latencyMs, repaired, model }) =>
        Either.right({ clusters, costUsd, latencyMs, repaired, model }),
      ),
      Effect.catchTag("StoryTaskFailedError", (error) => Effect.succeed(Either.left(error))),
    ),
  checkSameRun: (request: JudgeDuplicatesOptions) =>
    judgeDuplicates(request).pipe(
      Effect.map(({ groups, costUsd, latencyMs, repaired, model }) =>
        Either.right({ groups, costUsd, latencyMs, repaired, model }),
      ),
      Effect.catchTag("StoryTaskFailedError", (error) => Effect.succeed(Either.left(error))),
    ),
};
