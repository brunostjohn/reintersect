import type { ReintersectApiPrincipal } from "@reintersect/api";
import type { IdMentionOccurrence, MentionOccurrence, ResolvedMention } from "./types";
import { PrismaService } from "@reintersect/database";
import { conversationTitleText } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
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

export const loadDocumentMentionLookups = Effect.fn("reintersectApi.document.loadMentionLookups")(
  function* (occurrences: ReadonlyArray<MentionOccurrence>, principal: ReintersectApiPrincipal) {
    const db = yield* PrismaService;

    const records = yield* Effect.all(
      {
        people: db.member.findMany({
          where: {
            id: { in: idsFor(occurrences, "person") },
            organizationId: principal.workspaceId,
            deactivated: false,
          },
          include: { user: true },
        }),
        circlesById: db.team.findMany({
          where: {
            id: { in: idsFor(occurrences, "circle") },
            orgId: principal.workspaceId,
            teamMembers: { some: { memberId: principal.memberId, disabled: false } },
          },
        }),
        circlesBySlug: db.team.findMany({
          where: {
            slug: { in: slugsFor(occurrences) },
            orgId: principal.workspaceId,
            teamMembers: { some: { memberId: principal.memberId, disabled: false } },
          },
        }),
        conversations: db.teamMessageBoardPost.findMany({
          where: {
            id: { in: idsFor(occurrences, "conversation") },
            team: {
              orgId: principal.workspaceId,
              teamMembers: { some: { memberId: principal.memberId, disabled: false } },
            },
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
        records.circlesById,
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
        records.circlesBySlug,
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
        records.conversations,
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
