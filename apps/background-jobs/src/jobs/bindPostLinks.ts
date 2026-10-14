import { Config, Effect, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { memoryExtrasOn } from "#memory/extrasFlag";
import { bindDerivedPostLinks } from "#memory/postLinkDerived";
import { bindPostLinks, loadPostLinkSource } from "#memory/postLinks";

const BIND_POST_LINKS_JOB = "bind-post-links";

const agentMemoryProcessingEnabled = Config.boolean("AGENT_MEMORY_PROCESSING_ENABLED").pipe(
  Config.withDefault(true),
  Effect.orDie,
);

export const BindPostLinks = createJob({
  id: BIND_POST_LINKS_JOB,
  payload: Schema.Struct({ postId: Schema.String, derived: Schema.Boolean }),
  concurrency: 4,
  run: Effect.fn("jobs.bindPostLinks")(function* ({ derived, postId }) {
    const loaded = yield* loadPostLinkSource(postId);

    if (Option.isNone(loaded)) return;

    const post = loaded.value;

    yield* bindPostLinks(post);

    if (!derived) return;

    const memoryProcessing = yield* agentMemoryProcessingEnabled;

    if (!memoryProcessing) {
      return yield* Effect.logInfo(
        "Skipped derived post links because agent memory processing is off",
        { job: BIND_POST_LINKS_JOB, postId },
      );
    }

    const extrasOn = yield* memoryExtrasOn({
      job: BIND_POST_LINKS_JOB,
      organizationId: post.team.orgId,
    });

    if (!extrasOn) return;

    yield* bindDerivedPostLinks(post);
  }),
});
