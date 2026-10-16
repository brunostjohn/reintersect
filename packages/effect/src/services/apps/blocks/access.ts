import type { IntegrationBlockAudienceKind, Prisma } from "@reintersect/database/generatedClient";
import type { IntegrationBlockTree } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Option } from "effect";
import { isAdminRole } from "#services/apps/registry/adminRoles";
import {
  IntegrationBlockForbiddenError,
  IntegrationBlockNotFoundError,
  IntegrationBlockStaleError,
} from "./errors";
import { decodeStoredTree, locateInTree, treeAssetIds } from "./tree";

export const INTEGRATION_BLOCK_SELECT = {
  id: true,
  appId: true,
  installId: true,
  organizationId: true,
  teamId: true,
  postId: true,
  commentId: true,
  messageId: true,
  invocationId: true,
  blockType: true,
  tree: true,
  revision: true,
  final: true,
  reopenable: true,
  summary: true,
  removedAt: true,
  staleAfter: true,
  createdByMemberId: true,
  insertSource: true,
  createdAt: true,
  updatedAt: true,
  data: { select: { props: true, state: true, stateVersion: true } },
  message: { select: { fromMemberId: true, toMemberId: true } },
  install: {
    select: {
      id: true,
      appId: true,
      organizationId: true,
      kind: true,
      memberId: true,
      status: true,
      scopes: true,
      installedByMemberId: true,
      app: { select: { archivedAt: true, ownerMemberId: true } },
      version: { select: { manifest: true } },
    },
  },
} as const;

export const loadIntegrationBlock = Effect.fn("integrationBlocks.load")(function* (
  blockId: string,
) {
  const db = yield* PrismaService;

  return yield* db.integrationBlock
    .findUnique({ where: { id: blockId }, select: INTEGRATION_BLOCK_SELECT })
    .pipe(
      Effect.flatMap(Effect.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new IntegrationBlockNotFoundError({ blockId })),
      ),
    );
});

export type LoadedIntegrationBlock = Effect.Effect.Success<ReturnType<typeof loadIntegrationBlock>>;

export interface IntegrationBlockActor {
  readonly memberId: string;
  readonly userId: string;
  readonly orgId: string;
}

export interface IntegrationBlockViewer {
  readonly memberId: string;
  readonly admin: boolean;
}

export const integrationBlockVisibleTo = (memberId: string) =>
  ({
    organization: { members: { some: { id: memberId, deactivated: false } } },
    OR: [
      {
        OR: [{ postId: { not: null } }, { commentId: { not: null } }],
        team: { teamMembers: { some: { memberId, disabled: false } } },
      },
      { message: { OR: [{ fromMemberId: memberId }, { toMemberId: memberId }] } },
      { invocation: { invokerMemberId: memberId } },
      {
        postId: null,
        commentId: null,
        messageId: null,
        invocationId: null,
        createdByMemberId: memberId,
      },
    ],
  }) satisfies Prisma.IntegrationBlockWhereInput;

export const isIntegrationBlockVisibleTo = Effect.fn("integrationBlocks.isVisibleTo")(function* (
  blockId: string,
  memberId: string,
) {
  const db = yield* PrismaService;

  const visible = yield* db.integrationBlock.count({
    where: { id: blockId, ...integrationBlockVisibleTo(memberId) },
  });

  return visible > 0;
});

const teamMembership = Effect.fn("integrationBlocks.teamMembership")(function* (
  teamId: string,
  memberId: string,
) {
  const db = yield* PrismaService;

  const membership = yield* db.teamMember.findFirst({
    where: { teamId, memberId, disabled: false },
    select: { role: true },
  });

  return Option.fromNullable(membership);
});

const hasAdminRole = ({ role }: { readonly role: string }) => isAdminRole(role);

export type AuthorizableIntegrationBlock = Pick<
  LoadedIntegrationBlock,
  "id" | "organizationId" | "teamId"
>;

export const authorizeIntegrationBlock = Effect.fn("integrationBlocks.authorize")(function* (
  block: AuthorizableIntegrationBlock,
  actor: Pick<IntegrationBlockActor, "memberId" | "orgId">,
) {
  const db = yield* PrismaService;

  if (block.organizationId !== actor.orgId) {
    return yield* new IntegrationBlockNotFoundError({ blockId: block.id });
  }
  if (!(yield* isIntegrationBlockVisibleTo(block.id, actor.memberId))) {
    return yield* new IntegrationBlockForbiddenError({ blockId: block.id, reason: "access" });
  }

  const member = yield* db.member.findUnique({
    where: { id: actor.memberId },
    select: { role: true },
  });
  const team = yield* Effect.transposeMapOption(Option.fromNullable(block.teamId), (teamId) =>
    teamMembership(teamId, actor.memberId),
  ).pipe(Effect.map(Option.flatten));

  return {
    memberId: actor.memberId,
    admin:
      Option.exists(Option.fromNullable(member), hasAdminRole) || Option.exists(team, hasAdminRole),
  } satisfies IntegrationBlockViewer;
});

interface StoredSlot {
  readonly slot: string;
  readonly kind: IntegrationBlockAudienceKind;
  readonly creatorMemberId: string | null;
  readonly memberIds: ReadonlyArray<string>;
  readonly tree: IntegrationBlockTree;
}

export const passesSlot = (slot: StoredSlot, viewer: IntegrationBlockViewer) =>
  Match.value(slot.kind).pipe(
    Match.when("Creator", () => slot.creatorMemberId === viewer.memberId),
    Match.when("Members", () => Array.contains(slot.memberIds, viewer.memberId)),
    Match.when("Admins", () => viewer.admin),
    Match.exhaustive,
  );

const loadSlots = Effect.fn("integrationBlocks.loadSlots")(function* (blockId: string) {
  const db = yield* PrismaService;

  const slots = yield* db.integrationBlockAudienceSlot.findMany({
    where: { blockId },
    select: {
      slot: true,
      kind: true,
      creatorMemberId: true,
      tree: true,
      members: { select: { memberId: true } },
    },
  });

  return yield* Effect.forEach(slots, ({ tree, members, ...slot }) =>
    Effect.map(decodeStoredTree(tree), (decoded) => ({
      ...slot,
      tree: decoded,
      memberIds: Array.map(members, ({ memberId }) => memberId),
    })),
  );
});

interface AssertAudienceOptions {
  readonly block: Pick<LoadedIntegrationBlock, "id" | "tree" | "revision">;
  readonly viewer: IntegrationBlockViewer;
  readonly contains: (tree: IntegrationBlockTree) => boolean;
}

export const assertBlockAudience = Effect.fn("integrationBlocks.assertAudience")(function* ({
  block,
  viewer,
  contains,
}: AssertAudienceOptions) {
  const tree = yield* decodeStoredTree(block.tree);
  const slots = yield* loadSlots(block.id);

  const chain = yield* Option.match(locateInTree(tree, slots, contains), {
    onNone: () =>
      Effect.fail(new IntegrationBlockStaleError({ blockId: block.id, revision: block.revision })),
    onSome: Effect.succeed,
  });

  if (!Array.every(chain, (slot) => passesSlot(slot, viewer))) {
    return yield* new IntegrationBlockForbiddenError({ blockId: block.id, reason: "audience" });
  }
});

const BLOCK_ASSET_ACCESS_SELECT = {
  id: true,
  organizationId: true,
  teamId: true,
  tree: true,
  revision: true,
} as const;

export interface AssertBlockAssetAudienceOptions {
  readonly blockId: string;
  readonly assetId: string;
  readonly memberId: string;
}

export const assertBlockAssetAudience = Effect.fn("integrationBlocks.assertAssetAudience")(
  function* ({ blockId, assetId, memberId }: AssertBlockAssetAudienceOptions) {
    const db = yield* PrismaService;

    const block = yield* db.integrationBlock
      .findUnique({ where: { id: blockId }, select: BLOCK_ASSET_ACCESS_SELECT })
      .pipe(
        Effect.flatMap(Effect.fromNullable),
        Effect.catchTag("NoSuchElementException", () =>
          Effect.fail(new IntegrationBlockNotFoundError({ blockId })),
        ),
      );
    const viewer = yield* authorizeIntegrationBlock(block, {
      memberId,
      orgId: block.organizationId,
    });

    yield* assertBlockAudience({
      block,
      viewer,
      contains: (tree) => Array.contains(treeAssetIds(tree), assetId),
    });
  },
);
