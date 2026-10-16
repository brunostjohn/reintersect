import type { SessionCtx } from "@reintersect/zero/helpers";
import type { BlockRow, HostColumns, PlacedInstall } from "./hostPlan";
import type { IntegrationBlockHostRef } from "./hostRecord";
import { createId } from "@paralleldrive/cuid2";
import { TransactionService } from "@reintersect/effect/clientServices";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException, NotAllowedException } from "@reintersect/zero/effect/errors";
import { accessibleIntegrationBlock, isActiveTeamMember } from "@reintersect/zero/helpers";
import { Array, Clock, Effect, HashSet, Match, Option } from "effect";
import { deferHostLifecycle, deferRemovals } from "./hostAnnounce";
import { integrationBlockAtomsOf, rewriteIntegrationBlockAtoms } from "./hostDocument";
import { placementReaches, planHostBlocks } from "./hostPlan";
import { loadHostDocument } from "./hostRecord";

const hostBlocks = (host: IntegrationBlockHostRef) =>
  builder.integrationBlock.where(({ and, cmp }) =>
    Match.value(host).pipe(
      Match.when({ kind: "post" }, ({ id }) =>
        and(cmp("postId", "=", id), cmp("commentId", "IS", null)),
      ),
      Match.when({ kind: "comment" }, ({ id }) => cmp("commentId", "=", id)),
      Match.when({ kind: "message" }, ({ id }) => cmp("messageId", "=", id)),
      Match.exhaustive,
    ),
  );

const invalidAtom = () =>
  new InvalidArgumentException({
    message: "Remove unsupported content and try again",
    argumentName: "content",
  });

interface ActiveCircleMembersOptions {
  readonly circleId: string;
  readonly memberIds: ReadonlyArray<string>;
}

const activeCircleMemberIds = Effect.fn("integrationBlocks.activeCircleMemberIds")(function* ({
  circleId,
  memberIds,
}: ActiveCircleMembersOptions) {
  const tx = yield* TransactionService;

  const members = yield* tx.run(
    isActiveTeamMember(
      builder.teamMember.where("teamId", "=", circleId).where("memberId", "IN", [...memberIds]),
    ),
  );

  return Array.map(members, ({ memberId }) => memberId);
});

const directMessageMemberIds = Effect.fn("integrationBlocks.directMessageMemberIds")(function* (
  messageId: string,
) {
  const tx = yield* TransactionService;

  const message = yield* tx.run(builder.memberChatMessage.where("id", "=", messageId).one());

  return Option.match(Option.fromNullable(message), {
    onNone: () => Array.empty<string>(),
    onSome: ({ fromMemberId, toMemberId }) => [fromMemberId, toMemberId],
  });
});

const hostMemberIds = (columns: HostColumns, developerIds: ReadonlyArray<string>) =>
  Match.value(columns).pipe(
    Match.when({ teamId: Match.string }, ({ teamId }) =>
      activeCircleMemberIds({ circleId: teamId, memberIds: developerIds }),
    ),
    Match.when({ messageId: Match.string }, ({ messageId }) => directMessageMemberIds(messageId)),
    Match.orElse(() => Effect.succeed(Array.empty<string>())),
  );

interface PlacementReachOptions {
  readonly columns: HostColumns;
  readonly placed: ReadonlyArray<BlockRow>;
}

const placementInReach = Effect.fn("integrationBlocks.placementInReach")(function* ({
  columns,
  placed,
}: PlacementReachOptions) {
  const tx = yield* TransactionService;

  const installIds = Array.dedupe(Array.map(placed, ({ installId }) => installId));

  if (!Array.isNonEmptyReadonlyArray(installIds)) return true;

  const installs: ReadonlyArray<PlacedInstall> = yield* tx.run(
    builder.appInstall.where("id", "IN", [...installIds]),
  );
  const developerIds = Array.filterMap(installs, ({ kind, memberId }) =>
    kind === "DevMember" ? Option.fromNullable(memberId) : Option.none(),
  );
  const memberIds = yield* Effect.if(Array.isNonEmptyReadonlyArray(developerIds), {
    onTrue: () => hostMemberIds(columns, developerIds),
    onFalse: () => Effect.succeed(Array.empty<string>()),
  });
  const reaches = placementReaches(HashSet.fromIterable(memberIds));

  return installs.length === installIds.length && Array.every(installs, reaches);
});

export const announceDeletedHostBlocks = Effect.fn("integrationBlocks.announceDeletedHost")(
  function* (
    host:
      | IntegrationBlockHostRef
      | { readonly kind: "comments"; readonly ids: ReadonlyArray<string> },
  ) {
    const tx = yield* TransactionService;

    const blocks = yield* tx.run(
      Match.value(host)
        .pipe(
          Match.when({ kind: "comments" }, ({ ids }) =>
            builder.integrationBlock.where("commentId", "IN", [...ids]),
          ),
          Match.when({ kind: "post" }, ({ id }) =>
            builder.integrationBlock.where(({ and, cmp, exists, not, or }) =>
              and(
                cmp("postId", "=", id),
                or(
                  cmp("commentId", "IS", null),
                  not(exists("comment", (comment) => comment.whereExists("streamEntry"))),
                ),
              ),
            ),
          ),
          Match.orElse((single) => hostBlocks(single)),
        )
        .where("removedAt", "IS", null),
    );

    yield* deferRemovals(blocks);
  },
);

export const syncIntegrationBlockHost = Effect.fn("integrationBlocks.syncHost")(function* (
  host: IntegrationBlockHostRef,
  ctx: SessionCtx,
) {
  const tx = yield* TransactionService;

  const document = yield* loadHostDocument(host);
  const atoms = yield* Effect.forEach(integrationBlockAtomsOf(document.content), (atom) =>
    Effect.orElseFail(atom, invalidAtom),
  );
  const ids = Array.dedupe(Array.map(atoms, ({ blockId }) => blockId));
  const referenced = builder.integrationBlock.where("id", "IN", [...ids]);
  const rows = yield* Effect.if(Array.isNonEmptyReadonlyArray(ids), {
    onTrue: () => tx.run(referenced),
    onFalse: () => Effect.succeed([]),
  });
  const accessible = yield* Effect.if(Array.isNonEmptyReadonlyArray(ids), {
    onTrue: () => tx.run(accessibleIntegrationBlock(ctx)(referenced)),
    onFalse: () => Effect.succeed([]),
  });
  const attached = yield* tx.run(hostBlocks(host).where("removedAt", "IS", null));
  const plan = planHostBlocks({
    atoms,
    rows,
    accessibleIds: HashSet.fromIterable(Array.map(accessible, ({ id }) => id)),
    attached,
    columns: document.columns,
    ctx,
  });

  const inReach = yield* placementInReach({
    columns: document.columns,
    placed: [...plan.claimed, ...plan.clones],
  });

  if (Option.isSome(plan.rejected) || !inReach) {
    return yield* new NotAllowedException({ message: "This block can't be copied here" });
  }

  const now = yield* Clock.currentTimeMillis;

  const cloned = yield* Effect.forEach(plan.clones, (source) =>
    Effect.map(Effect.sync(createId), (id) => ({ id, source })),
  );

  yield* Effect.forEach(
    plan.claimed,
    ({ id }) => tx.mutate.integrationBlock.update({ id, ...document.columns, updatedAt: now }),
    { discard: true },
  );
  yield* Effect.forEach(
    cloned,
    ({ id, source }) =>
      tx.mutate.integrationBlock.insert({
        id,
        appId: source.appId,
        installId: source.installId,
        organizationId: source.organizationId,
        ...document.columns,
        blockType: source.blockType,
        tree: source.tree,
        treeText: source.treeText,
        summary: source.summary,
        revision: 0,
        catalogVersion: source.catalogVersion,
        final: false,
        reopenable: source.reopenable,
        renderedAt: now,
        staleAfter: now,
        removedAt: null,
        createdByMemberId: ctx.memberId,
        insertSource: "Clone",
        createdAt: now,
        updatedAt: now,
      }),
    { discard: true },
  );
  yield* Effect.forEach(
    plan.removed,
    ({ id }) => tx.mutate.integrationBlock.update({ id, removedAt: now, updatedAt: now }),
    { discard: true },
  );

  yield* document
    .update(
      rewriteIntegrationBlockAtoms(
        document.content,
        plan.attrsFor(Array.map(cloned, ({ id }) => id)),
      ),
    )
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(cloned) || plan.normalized));
  yield* deferHostLifecycle({
    ctx,
    columns: document.columns,
    claimed: plan.claimed,
    cloned,
    removed: plan.removed,
  });
});
