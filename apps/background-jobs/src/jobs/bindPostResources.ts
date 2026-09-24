import type { Prisma } from "@reintersect/database";
import type { IntegrationProviderValue } from "@reintersect/effect/schema";
import { FetchHttpClient } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { integrationToolkitSlug, parseConnectorResourceUrl } from "@reintersect/effect/schema";
import {
  getExternalReferenceAttrs,
  getLinkHrefs,
} from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, Effect, HashMap, Option, pipe, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { ensureConnectorResources } from "#memory/connectorResourceFetch";
import { ConnectorScheduling } from "#memory/connectorScheduling";
import { memoryExtrasOn } from "#memory/extrasFlag";

const BIND_POST_RESOURCES_JOB = "bind-post-resources";

interface PostResourceRef {
  readonly externalRef: string;
  readonly provider: IntegrationProviderValue;
}

interface ScheduleMentionWriteBacksOptions {
  readonly changed: ReadonlyArray<PostResourceRef>;
  readonly organizationId: string;
}

const scheduleMentionWriteBacks = Effect.fn("jobs.bindPostResources.writeBack")(function* ({
  changed,
  organizationId,
}: ScheduleMentionWriteBacksOptions) {
  const scheduling = yield* ConnectorScheduling;

  yield* Effect.forEach(
    Array.filter(changed, ({ provider }) => provider !== "Granola"),
    ({ externalRef, provider }) =>
      scheduling
        .scheduleResourceWriteBack({
          externalRef,
          organizationId,
          provider: integrationToolkitSlug(provider),
        })
        .pipe(
          Effect.catchAll((cause) =>
            Effect.logWarning("Could not schedule the mention write-back", {
              cause,
              externalRef,
              organizationId,
            }),
          ),
        ),
    { discard: true },
  );
});

const BOUND_POST_SELECT = {
  content: true,
  title: true,
  comments: { select: { content: true } },
  team: { select: { orgId: true } },
} satisfies Prisma.TeamMessageBoardPostSelect;

export const BindPostResources = createJob({
  id: BIND_POST_RESOURCES_JOB,
  payload: Schema.Struct({ postId: Schema.String }),
  concurrency: 4,
  run: Effect.fn("jobs.bindPostResources")(function* ({ postId }) {
    const db = yield* PrismaService;

    const loaded = yield* db.teamMessageBoardPost
      .findUnique({ where: { id: postId }, select: BOUND_POST_SELECT })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(loaded)) return;

    const post = loaded.value;
    const organizationId = post.team.orgId;

    const extrasOn = yield* memoryExtrasOn({ job: BIND_POST_RESOURCES_JOB, organizationId });

    if (!extrasOn) return;

    const documents = [
      post.title,
      post.content,
      ...Array.map(post.comments, ({ content }) => content),
    ];
    const carried = Array.filterMap(getExternalReferenceAttrs(...documents), ({ title, url }) =>
      Option.map(parseConnectorResourceUrl(url), (link) => ({ link, title })),
    );
    const nodeTitles = HashMap.fromIterable(
      Array.map(carried, ({ link, title }) => [link.url, title] as const),
    );
    const found = pipe(
      [
        ...Array.map(carried, ({ link }) => link),
        ...Array.filterMap(getLinkHrefs(...documents), parseConnectorResourceUrl),
      ],
      Array.dedupeWith((left, right) => left.externalRef === right.externalRef),
    );
    const bound = yield* ensureConnectorResources({ links: found, organizationId }).pipe(
      Effect.provide(FetchHttpClient.layer),
    );
    const existing = yield* db.postResource.findMany({
      where: { postId },
      select: { externalRef: true, provider: true, boundBy: true },
    });
    const existingRefs = Array.map(existing, ({ externalRef }) => externalRef);
    const boundRefs = Array.map(bound, ({ externalRef }) => externalRef);
    const carriedRefs = pipe(
      bound,
      Array.filter(({ url }) => HashMap.has(nodeTitles, url)),
      Array.map(({ externalRef }) => externalRef),
    );

    yield* Effect.forEach(
      bound,
      ({ externalRef, provider, url }) => {
        const nodeTitle = Option.getOrElse(HashMap.get(nodeTitles, url), () => null);

        return db.postResource.upsert({
          where: { postId_externalRef: { postId, externalRef } },
          create: { organizationId, postId, provider, externalRef, boundBy: "post", nodeTitle },
          update: { nodeTitle },
        });
      },
      { discard: true },
    );

    yield* db.postResource.deleteMany({
      where: { postId, boundBy: "post", externalRef: { notIn: boundRefs } },
    });
    yield* db.postResource.updateMany({
      where: { postId, externalRef: { notIn: carriedRefs }, nodeTitle: { not: null } },
      data: { nodeTitle: null },
    });

    yield* scheduleMentionWriteBacks({
      changed: [
        ...Array.filter(bound, ({ externalRef }) => !Array.contains(existingRefs, externalRef)),
        ...Array.filter(
          existing,
          ({ boundBy, externalRef }) =>
            boundBy === "post" && !Array.contains(boundRefs, externalRef),
        ),
      ],
      organizationId,
    });
  }),
});
