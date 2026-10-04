import type { ConnectCallMirrorPerson } from "@reintersect/database";
import type { Prisma } from "@reintersect/database/generatedClient";
import type { ConnectViewCallRecap } from "@reintersect/effect/schema";
import type { ConnectViewTarget } from "./viewContext";
import { CallSummarySchema } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { buildPublicRecapChrome } from "@reintersect/effect/calls";
import { NotFoundError } from "@reintersect/effect/errors";
import { backendUrl } from "@reintersect/effect/utils";
import { Array, Effect, Match, Option, pipe, Schema, String } from "effect";
import { DbError } from "#errors/index";
import { findViewCallRef, hasReadySummary } from "./viewCallRefs";
import { loadViewContext } from "./viewContext";
import { conversationNotFound, visiblePostsWhere } from "./viewVisibility";

const MIRROR_RECAP_SELECT = {
  title: true,
  status: true,
  startedAt: true,
  endedAt: true,
  durationSeconds: true,
  degraded: true,
  degradedGapMinutes: true,
  originWorkspaceName: true,
  people: true,
  summary: true,
  processingStatus: true,
  recapDeletedAt: true,
} satisfies Prisma.ConnectCallMirrorSelect;

type MirrorRecapRow = Prisma.ConnectCallMirrorGetPayload<{ select: typeof MIRROR_RECAP_SELECT }>;

const recapUnavailable = () => new NotFoundError({ message: "The call summary is not available" });

interface RecapPersonOptions {
  readonly person: ConnectCallMirrorPerson;
  readonly originWorkspaceName: string;
}

const onOriginSide = ({ person, originWorkspaceName }: RecapPersonOptions) =>
  Option.match(Option.fromNullable(person.handle), {
    onSome: String.startsWith("m"),
    onNone: () => person.kind === "external" && person.workspaceName === originWorkspaceName,
  });

const recapParticipant = (options: RecapPersonOptions) => {
  const { key, name, workspaceName, joined, handle, avatarUrl } = options.person;
  const originSide = onOriginSide(options);

  return {
    id: key,
    name: pipe(
      Option.fromNullable(workspaceName),
      Option.filter(() => !originSide),
      Option.match({ onNone: () => name, onSome: (workspace) => `${name} · ${workspace}` }),
    ),
    kind: originSide ? ("member" as const) : ("guest" as const),
    image: pipe(
      Option.fromNullable(avatarUrl),
      Option.filter(() => joined),
      Option.map((url) => new URL(url, backendUrl).toString()),
      Option.getOrNull,
    ),
    imageTransformedAt: null,
    joined,
    handle,
  };
};

const recapFromMirror = (mirror: MirrorRecapRow) =>
  pipe(
    Option.liftPredicate(mirror, hasReadySummary),
    Option.flatMap(({ summary }) => Schema.decodeUnknownOption(CallSummarySchema)(summary)),
    Option.map((summary) => ({
      call: {
        title: mirror.title,
        workspaceName: mirror.originWorkspaceName,
        workspaceLogo: null,
        workspaceLogoTransformedAt: null,
        startedAt: mirror.startedAt?.getTime() ?? null,
        endedAt: mirror.endedAt?.getTime() ?? null,
        durationSeconds: mirror.durationSeconds,
        degraded: mirror.degraded,
        degradedGapMinutes: mirror.degradedGapMinutes,
      },
      participants: Array.map(mirror.people, (person) =>
        recapParticipant({ person, originWorkspaceName: mirror.originWorkspaceName }),
      ),
      summary,
    })),
  );

const loadMirrorRecap = Effect.fn("connect.view.mirrorRecap")(function* (mirrorId: string) {
  const db = yield* PrismaService;

  const mirror = yield* db.connectCallMirror
    .findUnique({ where: { id: mirrorId }, select: MIRROR_RECAP_SELECT })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the shared call" })));

  return yield* Option.flatMap(Option.fromNullable(mirror), recapFromMirror).pipe(
    Effect.catchTag("NoSuchElementException", () => Effect.fail(recapUnavailable())),
  );
});

export interface LoadViewCallRecapOptions extends ConnectViewTarget {
  readonly postId: string;
  readonly callId: string;
}

export const loadViewCallRecap = Effect.fn("connect.view.callRecap")(function* ({
  postId,
  callId,
  ...target
}: LoadViewCallRecapOptions) {
  const db = yield* PrismaService;

  const { visibility } = yield* loadViewContext(target);

  yield* db.teamMessageBoardPost
    .count({ where: { id: postId, ...visiblePostsWhere(visibility) } })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to load the shared conversation" })),
      Effect.filterOrFail((count) => count > 0, conversationNotFound),
    );

  const ref = yield* findViewCallRef({ visibility, postId, callId });

  yield* Effect.annotateCurrentSpan("call.id", ref.originCallId);

  const chrome = yield* Match.value(ref.kind).pipe(
    Match.when("call", () =>
      buildPublicRecapChrome(ref.id).pipe(
        Effect.catchTags({
          CallRecapUnavailableError: () => Effect.fail(recapUnavailable()),
          PublicRecapQueryError: ({ operation }) =>
            Effect.fail(
              new DbError({ message: `The shared call summary could not be read (${operation})` }),
            ),
        }),
      ),
    ),
    Match.when("mirror", () => loadMirrorRecap(ref.id)),
    Match.exhaustive,
  );

  return { ...chrome, viewerParticipantIds: [] } satisfies ConnectViewCallRecap;
});
