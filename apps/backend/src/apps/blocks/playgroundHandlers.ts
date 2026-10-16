import type {
  IntegrationBlockPreview,
  MatchIntegrationReferenceUrlPayload,
  PreviewIntegrationBlockPayload,
} from "./playground";
import {
  compareReferencePatternSpecificity,
  compileReferencePattern,
  matchReferencePattern,
  publicSuffixList,
  ReintersectAppManifestReferenceSchema,
} from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import {
  dispatchFailureReason,
  IntegrationBlockInstallNotFoundError,
  IntegrationBlockNotFoundError,
  IntegrationBlockPropsInvalidError,
  IntegrationBlockRenderInvalidError,
  IntegrationBlockTypeUnknownError,
  insertIntegrationBlock,
  toBlockJson,
} from "@reintersect/effect/services";
import { Array, Effect, Either, Option, pipe, Schema } from "effect";
import { requireAppsAccess } from "#apps/registry/access";
import { IntegrationBlockInsertFailedError } from "./errors";

interface PlaygroundActor {
  readonly memberId: string;
  readonly orgId: string;
}

const ManifestReferencesSchema = Schema.Struct({
  references: Schema.Array(ReintersectAppManifestReferenceSchema),
});

const PreviewRejection = Schema.Union(
  IntegrationBlockInstallNotFoundError,
  IntegrationBlockTypeUnknownError,
  IntegrationBlockPropsInvalidError,
  IntegrationBlockRenderInvalidError,
);

const actorOf = ({ member, org }: Effect.Effect.Success<typeof requireAppsAccess>) => ({
  memberId: member.id,
  orgId: org.id,
});

const loadDevInstall = Effect.fn("integrationBlocks.playground.devInstall")(function* (
  installId: string,
  { memberId, orgId }: PlaygroundActor,
) {
  const db = yield* PrismaService;

  const install = yield* db.appInstall
    .findFirst({
      where: {
        id: installId,
        organizationId: orgId,
        kind: "DevMember",
        memberId,
        status: { not: "Revoked" },
        app: { archivedAt: null },
      },
      select: { id: true, version: { select: { manifest: true } } },
    })
    .pipe(Effect.orDie);

  return yield* Option.match(Option.fromNullable(install), {
    onNone: () => Effect.fail(new IntegrationBlockInstallNotFoundError({ installId })),
    onSome: Effect.succeed,
  });
});

const readPreview = Effect.fn("integrationBlocks.playground.read")(function* (
  blockId: string,
  { memberId, orgId }: PlaygroundActor,
) {
  const db = yield* PrismaService;

  const block = yield* db.integrationBlock
    .findFirst({
      where: {
        id: blockId,
        organizationId: orgId,
        createdByMemberId: memberId,
        postId: null,
        commentId: null,
        messageId: null,
        removedAt: null,
        install: { kind: "DevMember", memberId },
      },
      select: {
        id: true,
        revision: true,
        summary: true,
        tree: true,
        treeText: true,
        final: true,
        reopenable: true,
        audienceSlots: { select: { slot: true, tree: true }, orderBy: { slot: "asc" } },
      },
    })
    .pipe(Effect.orDie);

  if (block === null) return yield* new IntegrationBlockNotFoundError({ blockId });

  const audienceSlots = yield* Effect.forEach(block.audienceSlots, ({ slot, tree }) =>
    Effect.map(toBlockJson(tree), (json) => ({ slot, tree: json })),
  );

  return {
    blockId: block.id,
    revision: block.revision,
    summary: block.summary,
    tree: yield* toBlockJson(block.tree),
    treeText: block.treeText,
    final: block.final,
    reopenable: block.reopenable,
    audienceSlots,
  } satisfies IntegrationBlockPreview;
});

const toPreviewError = (error: {
  readonly _tag: string;
}): Effect.Effect<never, typeof PreviewRejection.Type | IntegrationBlockInsertFailedError> =>
  Schema.is(PreviewRejection)(error)
    ? Effect.fail(error)
    : Effect.logWarning("Previewing an integration block failed", { reason: error._tag }).pipe(
        Effect.andThen(
          Effect.fail(
            new IntegrationBlockInsertFailedError({
              reason: dispatchFailureReason(error) === "unavailable" ? "unavailable" : "failed",
            }),
          ),
        ),
      );

const bestReferenceMatch = (manifest: unknown, url: string) =>
  pipe(
    Schema.decodeUnknownOption(ManifestReferencesSchema)(manifest),
    Option.map(({ references }) =>
      Array.flatMap(references, ({ kind, patterns }) =>
        Array.filterMap(patterns, ({ id, pattern }) =>
          pipe(
            Either.getRight(compileReferencePattern(pattern, { publicSuffixes: publicSuffixList })),
            Option.flatMap((compiled) =>
              Option.map(matchReferencePattern(compiled, url), (params) => ({
                compiled,
                match: { kind, patternId: id, params },
              })),
            ),
          ),
        ),
      ),
    ),
    Option.flatMap((candidates) =>
      Array.head(
        Array.sortWith(candidates, ({ compiled }) => compiled, compareReferencePatternSpecificity),
      ),
    ),
    Option.map(({ match }) => match),
    Option.getOrNull,
  );

export const integrationBlockPlaygroundHandlers = {
  PreviewIntegrationBlock: ({
    installId,
    blockType,
    props,
  }: typeof PreviewIntegrationBlockPayload.Type) =>
    Effect.gen(function* () {
      const actor = actorOf(yield* requireAppsAccess);

      yield* loadDevInstall(installId, actor);

      const inserted = yield* insertIntegrationBlock({
        organizationId: actor.orgId,
        installId,
        blockType,
        props,
        teamId: null,
        target: {},
        creatorMemberId: Option.some(actor.memberId),
        insertSource: "Playground",
        requireInsertable: false,
      }).pipe(Effect.catchAll(toPreviewError));

      return yield* readPreview(inserted.id, actor).pipe(Effect.orDie);
    }),
  ReadIntegrationBlockPreview: ({ blockId }: { readonly blockId: string }) =>
    Effect.flatMap(requireAppsAccess, (current) => readPreview(blockId, actorOf(current))),
  MatchIntegrationReferenceUrl: ({
    installId,
    url,
  }: typeof MatchIntegrationReferenceUrlPayload.Type) =>
    Effect.gen(function* () {
      const actor = actorOf(yield* requireAppsAccess);

      const install = yield* loadDevInstall(installId, actor);

      return { match: bestReferenceMatch(install.version.manifest, url) };
    }),
};
