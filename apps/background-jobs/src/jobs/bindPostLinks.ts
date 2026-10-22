import { Config, Effect, Option } from "effect";
import { BIND_POST_LINKS_JOB, BindPostLinksDefinition } from "#jobDefinitions/bindPostLinks";
import { implementJob } from "#lib/jobs/index";
import { memoryExtrasOn } from "#memory/extrasFlag";
import { bindDerivedPostLinks } from "#memory/postLinkDerived";
import { bindPostLinks, loadPostLinkSource } from "#memory/postLinks";

const agentMemoryProcessingEnabled = Config.boolean("AGENT_MEMORY_PROCESSING_ENABLED").pipe(
  Config.withDefault(true),
  Effect.orDie,
);

export const BindPostLinks = implementJob(BindPostLinksDefinition, {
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
