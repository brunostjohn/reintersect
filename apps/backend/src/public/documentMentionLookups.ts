import type { AppReachCircle } from "@reintersect/effect/services";
import type {
  DocumentAccessScope,
  IdMentionOccurrence,
  MentionOccurrence,
  ResolvedMention,
} from "./types";
import { PrismaService } from "@reintersect/database";
import {
  appReachesCircle,
  loadAppCircleReach,
  loadAppReachInstall,
} from "@reintersect/effect/services";
import { conversationTitleText } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, HashSet, Match, Option, pipe } from "effect";
import { documentText } from "./documentTraversal";
import { internalError } from "./errors";

const idsFor = (occurrences: ReadonlyArray<MentionOccurrence>, type: IdMentionOccurrence["type"]) =>
  pipe(
    occurrences,
    Array.filter((occurrence): occurrence is IdMentionOccurrence => occurrence.reference === "id"),
    Array.filter((occurrence) => occurrence.type === type),
    Array.map(({ id }) => id),
    HashSet.fromIterable,
    Array.fromIterable,
  );

const slugsFor = (occurrences: ReadonlyArray<MentionOccurrence>) =>
  pipe(
    occurrences,
    Array.filterMap((occurrence) =>
      occurrence.reference === "slug" ? Option.some(occurrence.slug) : Option.none(),
    ),
    HashSet.fromIterable,
    Array.fromIterable,
  );

const membershipOf = (scope: DocumentAccessScope) =>
  Match.value(scope).pipe(
    Match.when({ kind: "member" }, ({ memberId }) => ({
      teamMembers: { some: { memberId, disabled: false } },
    })),
    Match.when({ kind: "app" }, () => ({})),
    Match.exhaustive,
  );

const appReachableCircleIds = Effect.fn("reintersectApi.document.appReachableCircles")(function* (
  installId: string,
  circles: ReadonlyArray<AppReachCircle>,
) {
  const install = yield* Effect.if(Array.isNonEmptyReadonlyArray(circles), {
    onTrue: () => loadAppReachInstall(installId),
    onFalse: () => Effect.succeedNone,
  });
  const reachable = yield* Option.match(install, {
    onNone: () => Effect.succeed(Array.empty<AppReachCircle>()),
    onSome: (loaded) =>
      Effect.filter(circles, (circle) =>
        Effect.map(loadAppCircleReach(circle.id, [loaded]), (reach) =>
          appReachesCircle(circle, reach)(loaded),
        ),
      ),
  });

  return HashSet.fromIterable(Array.map(reachable, ({ id }) => id));
});

const visibleCircleIds = (scope: DocumentAccessScope, circles: ReadonlyArray<AppReachCircle>) =>
  Match.value(scope).pipe(
    Match.when({ kind: "member" }, () =>
      Effect.succeed(HashSet.fromIterable(Array.map(circles, ({ id }) => id))),
    ),
    Match.when({ kind: "app" }, ({ installId }) => appReachableCircleIds(installId, circles)),
    Match.exhaustive,
  );

export const loadDocumentMentionLookups = Effect.fn("reintersectApi.document.loadMentionLookups")(
  function* (occurrences: ReadonlyArray<MentionOccurrence>, scope: DocumentAccessScope) {
    const db = yield* PrismaService;

    const membership = membershipOf(scope);
    const records = yield* Effect.all(
      {
        people: db.member.findMany({
          where: {
            id: { in: idsFor(occurrences, "person") },
            organizationId: scope.workspaceId,
            deactivated: false,
          },
          include: { user: true },
        }),
        circlesById: db.team.findMany({
          where: {
            id: { in: idsFor(occurrences, "circle") },
            orgId: scope.workspaceId,
            ...membership,
          },
        }),
        circlesBySlug: db.team.findMany({
          where: {
            slug: { in: slugsFor(occurrences) },
            orgId: scope.workspaceId,
            ...membership,
          },
        }),
        conversations: db.teamMessageBoardPost.findMany({
          where: {
            id: { in: idsFor(occurrences, "conversation") },
            team: { orgId: scope.workspaceId, ...membership },
          },
          include: { team: true },
        }),
      },
      { concurrency: 4 },
    ).pipe(
      Effect.catchTag("PrismaConnectionError", () =>
        Effect.fail(internalError("Document references could not be resolved.")),
      ),
    );
    const uniqueCircleSlugCount = pipe(
      records.circlesBySlug,
      Array.map(({ slug }) => slug),
      HashSet.fromIterable,
      HashSet.size,
    );

    yield* Effect.if(records.circlesBySlug.length === uniqueCircleSlugCount, {
      onFalse: () => Effect.fail(internalError("Document references could not be resolved.")),
      onTrue: () => Effect.void,
    });

    const visible = yield* visibleCircleIds(
      scope,
      Array.dedupeWith(
        [
          ...records.circlesById,
          ...records.circlesBySlug,
          ...Array.map(records.conversations, ({ team }) => team),
        ],
        (left, right) => left.id === right.id,
      ),
    ).pipe(
      Effect.catchTag("PrismaConnectionError", () =>
        Effect.fail(internalError("Document references could not be resolved.")),
      ),
    );
    const reachable = <Row>(rows: ReadonlyArray<Row>, circleOf: (row: Row) => string) =>
      Array.filter(rows, (row) => HashSet.has(visible, circleOf(row)));

    return {
      people: pipe(
        records.people,
        Array.map(
          (person) =>
            [
              person.id,
              {
                contextLabel: null,
                emoji: null,
                id: person.id,
                text: person.user.name.trim() || "Unknown member",
                type: "person",
              } satisfies ResolvedMention,
            ] as const,
        ),
        HashMap.fromIterable,
      ),
      circlesById: pipe(
        reachable(records.circlesById, ({ id }) => id),
        Array.map(
          (circle) =>
            [
              circle.id,
              {
                contextLabel: null,
                emoji: circle.emoji,
                id: circle.id,
                text: circle.name,
                type: "circle",
              } satisfies ResolvedMention,
            ] as const,
        ),
        HashMap.fromIterable,
      ),
      circlesBySlug: pipe(
        reachable(records.circlesBySlug, ({ id }) => id),
        Array.map(
          (circle) =>
            [
              circle.slug,
              {
                contextLabel: null,
                emoji: circle.emoji,
                id: circle.id,
                text: circle.name,
                type: "circle",
              } satisfies ResolvedMention,
            ] as const,
        ),
        HashMap.fromIterable,
      ),
      conversations: pipe(
        reachable(records.conversations, ({ teamId }) => teamId),
        Array.map(
          (conversation) =>
            [
              conversation.id,
              {
                contextLabel: conversation.team.name,
                emoji: conversation.team.emoji,
                id: conversation.id,
                text: Option.getOrElse(
                  conversationTitleText({
                    written: documentText(conversation.title),
                    machine: conversation.aiGeneratedTitle,
                  }),
                  () => "Untitled conversation",
                ),
                type: "conversation",
              } satisfies ResolvedMention,
            ] as const,
        ),
        HashMap.fromIterable,
      ),
    };
  },
);
