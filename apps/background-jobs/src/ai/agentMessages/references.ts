import type { Prisma } from "@reintersect/database";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { AgentReferenceView } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { AgentMessageAccess } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import {
  externalRefOfTarget,
  parseExternalReferenceUrl,
  parseWebReferenceUrl,
} from "@reintersect/effect/schema";
import { conversationTitleText } from "@reintersect/effect/utils";
import { ExternalReferenceAttrsSchema, getMatchingNodes } from "@reintersect/tiptap/isomorphic";
import { renderAgentDocument } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Match, Option, pipe, Schema } from "effect";
import { Audience, chatReadersFor } from "#ai/tools/audience";
import { referenceKey } from "./render.ts";

const REFERENCE_NODE_TYPES = ["externalReference", "referenceBlock"] as const;

const ReintersectIdentifierSchema = Schema.TemplateLiteralParser(
  Schema.Literal("post", "decision"),
  ":",
  Schema.NonEmptyString,
);

interface ExternalTarget {
  readonly reference: ExternalReferenceAttrs;
  readonly externalRef: string;
}

interface ReintersectTarget {
  readonly reference: ExternalReferenceAttrs;
  readonly kind: "post" | "decision";
  readonly id: string;
}

const referencesOf = (documents: ReadonlyArray<JSONContent>) =>
  pipe(
    Array.flatMap(documents, (document) => getMatchingNodes(document, REFERENCE_NODE_TYPES)),
    Array.filterMap(({ attrs }) => Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(attrs)),
    Array.dedupeWith((left, right) => referenceKey(left) === referenceKey(right)),
  );

const externalTarget = (reference: ExternalReferenceAttrs) =>
  pipe(
    Match.value(reference.provider).pipe(
      Match.when("web", () => Option.fromNullable(parseWebReferenceUrl(reference.url))),
      Match.whenOr("linear", "github", "granola", () =>
        Option.fromNullable(parseExternalReferenceUrl(reference.url)),
      ),
      Match.orElse(() => Option.none()),
    ),
    Option.map(
      (target): ExternalTarget => ({ reference, externalRef: externalRefOfTarget(target) }),
    ),
  );

const reintersectTarget = (reference: ExternalReferenceAttrs) =>
  pipe(
    Option.liftPredicate(reference, ({ provider }) => provider === "reintersect"),
    Option.flatMap(({ identifier }) =>
      Schema.decodeUnknownOption(ReintersectIdentifierSchema)(identifier),
    ),
    Option.map(([kind, , id]): ReintersectTarget => ({ reference, kind, id })),
  );

const noAccess = (kind: string): AgentReferenceView => ({ title: "", kind, access: "none" });

interface ReadableViewOptions {
  readonly kind: string;
  readonly title: string;
  readonly status?: string | null;
}

const readableView = ({ kind, title, status }: ReadableViewOptions): AgentReferenceView => ({
  title,
  status: status ?? undefined,
  kind,
  access: "ok",
});

const reintersectIds = (
  targets: ReadonlyArray<ReintersectTarget>,
  kind: ReintersectTarget["kind"],
) =>
  pipe(
    Array.filter(targets, (target) => target.kind === kind),
    Array.map(({ id }) => id),
    Array.dedupe,
  );

interface LoadMessageReferencesOptions {
  readonly documents: ReadonlyArray<JSONContent>;
  readonly access: AgentMessageAccess;
  readonly circleWhere: Prisma.TeamWhereInput;
}

export const loadMessageReferences = Effect.fn("ai.agentMessages.references")(function* ({
  documents,
  access,
  circleWhere,
}: LoadMessageReferencesOptions) {
  const db = yield* PrismaService;

  const readers = yield* chatReadersFor(access.audience);
  const references = referencesOf(documents);
  const { viewer } = access;

  if (Option.isNone(viewer) || !Array.isNonEmptyReadonlyArray(references)) {
    return HashMap.empty<string, AgentReferenceView>();
  }

  const externals = Array.filterMap(references, externalTarget);
  const reintersect = Array.filterMap(references, reintersectTarget);
  const postIds = reintersectIds(reintersect, "post");
  const decisionIds = reintersectIds(reintersect, "decision");
  const resourceLookup = Effect.if(Array.isNonEmptyReadonlyArray(externals), {
    onTrue: () =>
      db.connectorResource.findMany({
        where: {
          organizationId: viewer.value.orgId,
          goneAt: null,
          externalRef: { in: Array.dedupe(Array.map(externals, ({ externalRef }) => externalRef)) },
        },
        select: {
          externalRef: true,
          title: true,
          state: true,
          restricted: true,
          memberAccess: { where: { memberId: viewer.value.memberId }, select: { granted: true } },
        },
      }),
    onFalse: () => Effect.succeed([]),
  });
  const postLookup = Effect.if(Array.isNonEmptyReadonlyArray(postIds), {
    onTrue: () =>
      db.teamMessageBoardPost.findMany({
        where: { id: { in: postIds }, team: circleWhere },
        select: {
          id: true,
          title: true,
          aiGeneratedTitle: true,
          card: { select: { titleText: true, phase: true } },
        },
      }),
    onFalse: () => Effect.succeed([]),
  });
  const decisionLookup = Effect.if(Array.isNonEmptyReadonlyArray(decisionIds), {
    onTrue: () =>
      db.teamMessageBoardPostDecision.findMany({
        where: { id: { in: decisionIds }, post: { team: circleWhere } },
        select: { id: true, titleText: true },
      }),
    onFalse: () => Effect.succeed([]),
  });
  const [resources, posts, decisions] = yield* Effect.all(
    [resourceLookup, postLookup, decisionLookup],
    { concurrency: 3 },
  );

  const callerOnly = Audience.$is("Caller")(access.audience) && Option.isNone(readers);
  const resourceViews = HashMap.fromIterable(
    Array.map(resources, ({ externalRef, title, state, restricted, memberAccess }) => {
      const readable =
        !restricted || (callerOnly && Array.some(memberAccess, ({ granted }) => granted));

      return [externalRef, { title, state, readable }] as const;
    }),
  );
  const postViews = HashMap.fromIterable(
    Array.map(posts, ({ id, title, aiGeneratedTitle, card }) => {
      const written = renderAgentDocument(title as JSONContent);
      const titleText = pipe(
        Option.fromNullable(card?.titleText),
        Option.filter((text) => text.trim().length > 0),
        Option.orElse(() => conversationTitleText({ written, machine: aiGeneratedTitle })),
        Option.getOrElse(() => ""),
      );

      return [id, readableView({ kind: "post", title: titleText, status: card?.phase })] as const;
    }),
  );
  const decisionViews = HashMap.fromIterable(
    Array.map(
      decisions,
      ({ id, titleText }) => [id, readableView({ kind: "decision", title: titleText })] as const,
    ),
  );

  return HashMap.fromIterable([
    ...Array.filterMap(externals, ({ reference, externalRef }) =>
      Option.map(
        HashMap.get(resourceViews, externalRef),
        ({ title, state, readable }) =>
          [
            referenceKey(reference),
            readable
              ? readableView({ kind: reference.provider, title, status: state })
              : noAccess(reference.provider),
          ] as const,
      ),
    ),
    ...Array.map(
      reintersect,
      ({ reference, kind, id }) =>
        [
          referenceKey(reference),
          Option.getOrElse(HashMap.get(kind === "post" ? postViews : decisionViews, id), () =>
            noAccess(kind),
          ),
        ] as const,
    ),
  ]);
});
