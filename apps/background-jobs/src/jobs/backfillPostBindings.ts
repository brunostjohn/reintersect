import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Schema } from "effect";
import { BindPostResources } from "#jobs/bindPostResources";
import { createJob } from "#lib/jobs/index";
import { memoryExtrasOn } from "#memory/extrasFlag";
import { bindDerivedPostLinks } from "#memory/postLinkDerived";
import { bindPostLinks, loadPostLinkSource } from "#memory/postLinks";

const BACKFILL_POST_BINDINGS_JOB = "backfill-post-bindings";

const POST_PAGE_SIZE = 200;

const BIND_CONCURRENCY = 4;

interface BindPostOptions {
  readonly derived: boolean;
  readonly postId: string;
}

const bindPost = Effect.fn("jobs.backfillPostBindings.post")(function* ({
  derived,
  postId,
}: BindPostOptions) {
  const loaded = yield* loadPostLinkSource(postId);

  if (Option.isNone(loaded)) return;

  yield* bindPostLinks(loaded.value);
  yield* bindDerivedPostLinks(loaded.value).pipe(
    Effect.when(() => derived),
    Effect.catchTag("ConvertToTextError", (cause) =>
      Effect.logWarning("Skipped the derived links of one post", { cause, postId }),
    ),
  );
  yield* BindPostResources.run({ postId }, Option.none()).pipe(
    Effect.catchTags({
      AddJobError: (cause) =>
        Effect.logWarning("Skipped the resources of one post", { cause, postId }),
      GetQueueError: (cause) =>
        Effect.logWarning("Skipped the resources of one post", { cause, postId }),
    }),
  );
});

export const BackfillPostBindings = createJob({
  id: BACKFILL_POST_BINDINGS_JOB,
  payload: Schema.Struct({ organizationId: Schema.String }),
  concurrency: 1,
  run: Effect.fn("jobs.backfillPostBindings")(function* ({ organizationId }) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan({ organizationId });

    const derived = yield* memoryExtrasOn({
      job: BACKFILL_POST_BINDINGS_JOB,
      organizationId,
    });
    const walked = yield* Effect.iterate(
      { cursor: Option.none<string>(), done: false, posts: 0 },
      {
        while: ({ done }) => !done,
        body: (state) =>
          Effect.gen(function* () {
            const page = yield* db.teamMessageBoardPost.findMany({
              where: {
                team: { orgId: organizationId },
                id: Option.match(state.cursor, {
                  onNone: () => undefined,
                  onSome: (gt) => ({ gt }),
                }),
              },
              select: { id: true },
              orderBy: { id: "asc" },
              take: POST_PAGE_SIZE,
            });
            const postIds = page.map(({ id }) => id);

            yield* Effect.forEach(postIds, (postId) => bindPost({ derived, postId }), {
              concurrency: BIND_CONCURRENCY,
              discard: true,
            });

            const links = yield* db.postLink.count({ where: { fromPostId: { in: postIds } } });
            const resources = yield* db.postResource.count({ where: { postId: { in: postIds } } });

            yield* Effect.logInfo("Bound a page of posts", {
              links,
              organizationId,
              posts: page.length,
              resources,
            });

            return {
              cursor: Array.last(page).pipe(
                Option.map(({ id }) => id),
                Option.orElse(() => state.cursor),
              ),
              done: page.length < POST_PAGE_SIZE,
              posts: state.posts + page.length,
            };
          }),
      },
    );

    yield* Effect.logInfo("Backfilled the post bindings", {
      organizationId,
      posts: walked.posts,
    });
  }),
});
