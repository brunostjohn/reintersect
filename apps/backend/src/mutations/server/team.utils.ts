import { BackgroundJobs, CreateTeamDeleteKey } from "@reintersect/background-jobs";
import { MeilisearchService, PosthogService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { Effect } from "effect";

interface TeamDeleteSideEffectsArgs {
  teamId: string;
  teamSlug: string;
  userId: string;
  orgId: string;
}

export const teamDeleteSideEffects = Effect.fn("teamDeleteSideEffects")(function* ({
  teamId,
  teamSlug,
  userId,
  orgId,
}: TeamDeleteSideEffectsArgs) {
  const meilisearch = yield* MeilisearchService;
  const posthog = yield* PosthogService;
  const schedule = yield* BackgroundJobs;

  yield* defer(
    schedule("remove-notifications", {
      payload: { deleteKey: CreateTeamDeleteKey(teamId) },
      idempotencyKey: teamId,
    }),
  );

  const task = yield* meilisearch.circles.deleteDocument(teamId);
  yield* Effect.log(task, "Deleted team from MeiliSearch");

  yield* posthog.capture({
    distinctId: userId,
    event: "team_deleted",
    groups: {
      company: orgId,
      team: teamSlug,
    },
  });
});
