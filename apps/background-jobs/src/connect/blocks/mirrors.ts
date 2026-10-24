import type { JSONContent } from "@tiptap/core";
import type { BlockLocation } from "#connect/blocks/summaries";
import type { PeerCopies } from "#connect/copies/types";
import type { ApplyContext } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { rehostBlockTree, sharedBlockTree } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option } from "effect";
import { loadHostedBlocks } from "#connect/blocks/hosted";
import { blockHostWhere } from "#connect/blocks/summaries";
import { syncMirrorCopies } from "#connect/copies/attach";
import { NO_COPY_SET } from "#connect/copies/types";
import { integrationBlockMirrorId } from "#connect/ids";
import { targetCircle } from "#connect/reintersect/mirror";

export interface BlockMirrorDraft {
  readonly id: string;
  readonly originBlockId: string;
  readonly appId: string;
  readonly appName: string;
  readonly appIconKey: string | null;
  readonly appSystem: boolean;
  readonly blockType: string;
  readonly title: string;
  readonly summary: string;
  readonly tree: JSONContent;
  readonly revision: number;
  readonly final: boolean;
}

export interface DraftBlockMirrorsOptions extends BlockLocation {
  readonly context: ApplyContext;
  readonly content: JSONContent;
  readonly copies: PeerCopies;
}

export const draftBlockMirrors = Effect.fn("connect.draftBlockMirrors")(function* ({
  context,
  copies,
  ...host
}: DraftBlockMirrorsOptions) {
  const blocks = yield* loadHostedBlocks(host);

  return Array.filterMap(blocks, (block) =>
    Option.map(
      sharedBlockTree({ teamId: context.sourcePeer.teamId, tree: block.tree }),
      (shared): BlockMirrorDraft => {
        const blockCopies = Option.getOrElse(
          HashMap.get(copies.blocks, block.id),
          () => NO_COPY_SET,
        );

        return {
          id: integrationBlockMirrorId({
            originBlockId: block.id,
            targetPeerId: context.targetPeer.id,
          }),
          originBlockId: block.id,
          appId: block.appId,
          appName: block.app.name,
          appIconKey: block.app.iconAssetId,
          appSystem: block.app.system,
          blockType: block.blockType,
          title: block.title,
          summary: block.summary,
          tree: rehostBlockTree({
            tree: shared,
            assetOf: (assetId) => HashMap.get(blockCopies.targets, assetId),
          }),
          revision: block.revision,
          final: block.final,
        };
      },
    ),
  );
});

export const blockMirrorsOf = (drafts: ReadonlyArray<BlockMirrorDraft>) =>
  HashMap.fromIterable(Array.map(drafts, ({ originBlockId, id }) => [originBlockId, id] as const));

export interface SyncBlockMirrorsOptions extends BlockLocation {
  readonly context: ApplyContext;
  readonly drafts: ReadonlyArray<BlockMirrorDraft>;
  readonly copies: PeerCopies;
}

export const syncBlockMirrors = Effect.fn("connect.syncBlockMirrors")(function* ({
  context,
  drafts,
  copies,
  postId,
  commentId,
}: SyncBlockMirrorsOptions) {
  const db = yield* PrismaService;

  const existing = yield* db.integrationBlockMirror.findMany({
    where: blockHostWhere({ postId, commentId }),
    select: { id: true, revision: true, final: true },
  });
  const stale = Array.filterMap(existing, ({ id }) =>
    Option.liftPredicate(id, () => !Array.some(drafts, (draft) => draft.id === id)),
  );
  const changed = Array.filter(
    drafts,
    (draft) =>
      !Array.some(
        existing,
        ({ id, revision, final }) =>
          id === draft.id && revision === draft.revision && final === draft.final,
      ),
  );

  yield* Effect.when(
    Effect.all([
      db.fileUpload.updateMany({
        where: {
          uploadLocation: "IntegrationBlockMirror",
          locationId: { in: stale },
          status: "Uploaded",
        },
        data: { status: "MarkedForDeletion" },
      }),
      db.integrationBlockMirror.deleteMany({ where: { id: { in: stale } } }),
    ]),
    () => Array.isNonEmptyReadonlyArray(stale),
  );
  const circle = yield* Effect.when(targetCircle(context), () =>
    Array.isNonEmptyReadonlyArray(changed),
  );

  yield* Effect.forEach(
    Option.match(circle, {
      onNone: () => [],
      onSome: (host) => Array.map(changed, (draft) => ({ draft, host })),
    }),
    ({ draft: { id, tree, ...draft }, host }) => {
      const fields = { ...draft, tree, originWorkspaceName: context.originOrgName };

      return db.integrationBlockMirror
        .upsert({
          where: { id },
          create: {
            ...fields,
            id,
            peerId: context.targetPeer.id,
            organizationId: host.orgId,
            teamId: host.teamId,
            postId,
            commentId,
          },
          update: { ...fields, postId },
        })
        .pipe(
          Effect.andThen(
            syncMirrorCopies({
              copies: Option.getOrElse(
                HashMap.get(copies.blocks, draft.originBlockId),
                () => NO_COPY_SET,
              ),
              teamId: host.teamId,
              location: { uploadLocation: "IntegrationBlockMirror", locationId: id },
            }),
          ),
        );
    },
    { discard: true },
  );

  return Array.isNonEmptyReadonlyArray(stale) || Array.isNonEmptyReadonlyArray(changed);
});

export interface ReleaseBlockMirrorsOptions {
  readonly postId: Option.Option<string>;
  readonly commentIds: ReadonlyArray<string>;
}

export const releaseBlockMirrors = Effect.fn("connect.releaseBlockMirrors")(function* ({
  postId,
  commentIds,
}: ReleaseBlockMirrorsOptions) {
  const db = yield* PrismaService;

  const mirrors = yield* db.integrationBlockMirror.findMany({
    where: {
      OR: [
        ...Option.toArray(Option.map(postId, (id) => ({ postId: id, commentId: null }))),
        { commentId: { in: [...commentIds] } },
      ],
    },
    select: { id: true },
  });
  const ids = Array.map(mirrors, ({ id }) => id);

  yield* Effect.when(
    Effect.all([
      db.fileUpload.updateMany({
        where: {
          uploadLocation: "IntegrationBlockMirror",
          locationId: { in: ids },
          status: "Uploaded",
        },
        data: { status: "MarkedForDeletion" },
      }),
      db.integrationBlockMirror.deleteMany({ where: { id: { in: ids } } }),
    ]),
    () => Array.isNonEmptyReadonlyArray(ids),
  );
});
