import type { Prisma, TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type { SharedCallTarget, SharedDocumentScope } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { referencedCallIds, referencedConversationIds } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, HashSet, Match, Option } from "effect";

type SourcePeer = Pick<TeamConnectionPeer, "id" | "teamId">;

export interface ReferencedOptions {
  readonly sourcePeer: SourcePeer;
  readonly targetPeerId: string;
  readonly ids: ReadonlyArray<string>;
}

export const loadSharedIds = Effect.fn("connect.loadSharedIds")(function* ({
  sourcePeer,
  targetPeerId,
  ids,
}: ReferencedOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashSet.empty<string>();

  const mirrored = yield* db.connectReplica.findMany({
    where: {
      peerId: sourcePeer.id,
      OR: [{ postId: { in: [...ids] } }, { commentId: { in: [...ids] } }],
      object: { retractedAt: null, replicas: { some: { peerId: targetPeerId, state: "live" } } },
    },
    select: { postId: true, commentId: true },
  });

  return HashSet.fromIterable(
    Array.flatMap(mirrored, ({ postId, commentId }) =>
      Array.filterMap([postId, commentId], Option.fromNullable),
    ),
  );
});

const callObjectSelect = (targetPeerId: string) =>
  ({
    originPeerId: true,
    originRowId: true,
    parentObjectId: true,
    retractedAt: true,
    replicas: { where: { peerId: targetPeerId, state: "live" }, select: { callMirrorId: true } },
  }) satisfies Prisma.ConnectObjectSelect;

type CallObject = Prisma.ConnectObjectGetPayload<{
  select: ReturnType<typeof callObjectSelect>;
}>;

const WRITTEN_CALL_SELECT = {
  id: true,
  postId: true,
  title: true,
  team: { select: { slug: true } },
} satisfies Prisma.CallSelect & Prisma.ConnectCallMirrorSelect;

interface WrittenCall {
  readonly id: string;
  readonly postId: string;
  readonly title: string | null;
  readonly team: { readonly slug: string };
  readonly object: CallObject;
}

const loadSharedCalls = Effect.fn("connect.loadSharedCalls")(function* ({
  sourcePeer,
  targetPeerId,
  ids,
}: ReferencedOptions) {
  const db = yield* PrismaService;

  const { teamId } = sourcePeer;
  const empty = HashMap.empty<string, SharedCallTarget>();

  if (!Array.isNonEmptyReadonlyArray(ids) || teamId === null) return empty;

  const select = callObjectSelect(targetPeerId);

  const calls = yield* db.call.findMany({
    where: { id: { in: [...ids] }, teamId },
    select: WRITTEN_CALL_SELECT,
  });
  const callObjects = yield* db.connectObject.findMany({
    where: {
      originPeerId: sourcePeer.id,
      kind: "call",
      originRowId: { in: Array.map(calls, ({ id }) => id) },
    },
    select,
  });
  const mirrors = yield* db.connectCallMirror.findMany({
    where: { id: { in: [...ids] }, teamId, replica: { peerId: sourcePeer.id } },
    select: { ...WRITTEN_CALL_SELECT, replica: { select: { object: { select } } } },
  });

  const objectsByCall = HashMap.fromIterable(
    Array.map(callObjects, (object) => [object.originRowId, object] as const),
  );
  const written = Array.filter(
    [
      ...Array.filterMap(calls, ({ postId, team, ...call }) =>
        Option.all({
          postId: Option.fromNullable(postId),
          team: Option.fromNullable(team),
          object: HashMap.get(objectsByCall, call.id),
        }).pipe(Option.map((scoped) => ({ ...call, ...scoped }))),
      ),
      ...Array.filterMap(mirrors, ({ replica, ...mirror }) =>
        Option.map(Option.fromNullable(replica), ({ object }) => ({ ...mirror, object })),
      ),
    ],
    ({ object }) => object.retractedAt === null,
  );

  if (!Array.isNonEmptyReadonlyArray(written)) return empty;

  const target = yield* db.teamConnectionPeer.findUnique({
    where: { id: targetPeerId },
    select: { kind: true, team: { select: { slug: true } } },
  });
  const targetPosts = yield* db.connectReplica.findMany({
    where: {
      peerId: targetPeerId,
      objectId: {
        in: Array.filterMap(written, ({ object }) => Option.fromNullable(object.parentObjectId)),
      },
    },
    select: { objectId: true, postId: true },
  });

  const postsByObject = HashMap.fromIterable(
    Array.filterMap(targetPosts, ({ objectId, postId }) =>
      Option.map(Option.fromNullable(postId), (id) => [objectId, id] as const),
    ),
  );

  const targetCallId = ({ originPeerId, originRowId, replicas }: CallObject) =>
    originPeerId === targetPeerId
      ? Option.some(originRowId)
      : Option.flatMap(Array.head(replicas), ({ callMirrorId }) =>
          Option.fromNullable(callMirrorId),
        );

  const crossed = ({ postId, title, team, object }: WrittenCall) =>
    Option.flatMap(Option.fromNullable(target), ({ kind, team: targetTeam }) =>
      Match.value(kind).pipe(
        Match.withReturnType<Option.Option<SharedCallTarget>>(),
        Match.whenOr("slack", "discord", () =>
          Option.as(Array.head(object.replicas), {
            callId: object.originRowId,
            postId,
            teamSlug: team.slug,
            title,
          }),
        ),
        Match.when("reintersect", () =>
          Option.map(
            Option.all({
              callId: targetCallId(object),
              postId: Option.flatMap(Option.fromNullable(object.parentObjectId), (parentId) =>
                HashMap.get(postsByObject, parentId),
              ),
              teamSlug: Option.map(Option.fromNullable(targetTeam), ({ slug }) => slug),
            }),
            (located) => ({ ...located, title }),
          ),
        ),
        Match.exhaustive,
      ),
    );

  return HashMap.fromIterable(
    Array.filterMap(written, (call) =>
      Option.map(crossed(call), (shared) => [call.id, shared] as const),
    ),
  );
});

export interface LoadSharedScopeOptions {
  readonly sourcePeer: SourcePeer;
  readonly targetPeerId: string;
  readonly documents: ReadonlyArray<JSONContent>;
}

export const loadSharedScope = Effect.fn("connect.loadSharedScope")(function* ({
  sourcePeer,
  targetPeerId,
  documents,
}: LoadSharedScopeOptions) {
  const sharedIds = yield* loadSharedIds({
    sourcePeer,
    targetPeerId,
    ids: referencedConversationIds(documents),
  });
  const calls = yield* loadSharedCalls({
    sourcePeer,
    targetPeerId,
    ids: referencedCallIds(documents),
  });

  return { teamId: sourcePeer.teamId, sharedIds, calls } satisfies SharedDocumentScope;
});
