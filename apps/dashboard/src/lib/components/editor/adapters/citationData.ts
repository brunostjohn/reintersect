import type { ProvenanceMessageSourceKind } from "@reintersect/tiptap/isomorphic";
import { conversationPath, replyPath } from "@reintersect/effect/schema";
import { quoteSourceHash } from "@reintersect/tiptap/isomorphic";
import {
  callQuoteRecapHref,
  fromZeroQuery,
  setCitationDataAdapter,
} from "@reintersect/tiptap-svelte";
import { queries } from "@reintersect/zero";
import { usePrefetch, useZeroQuery } from "@reintersect/zero-svelte";
import { Match } from "effect";
import { actorData } from "./actorData";
import { mirrorSummaryHref, useCallOrMirrorReference } from "./callReference";

type ActorRow = Parameters<typeof actorData>[0];

const CITATION_PREFETCH_TTL = "30s";

interface CitedRow {
  readonly authorId: string | null;
  readonly author?: ActorRow | null;
  readonly content: unknown;
  readonly createdAt: number;
  readonly editedAt: number | null;
}

interface ResolutionRunRow {
  readonly requestedByMemberId: string | null;
  readonly requestedByMember?: NonNullable<ActorRow["member"]> & { readonly id: string };
  readonly resolutionNote: unknown;
  readonly createdAt: number;
}

interface CitedPostRow extends CitedRow {
  readonly id: string;
  readonly teamId: string;
  readonly team?: { readonly slug: string } | null;
  readonly comments?: (CitedRow & { readonly repliesToId: string | null }) | null;
  readonly decisions?: { readonly sourceRun?: ResolutionRunRow | null } | null;
}

interface CitationHrefOptions {
  readonly post: CitedPostRow;
  readonly kind: ProvenanceMessageSourceKind;
  readonly ref: string;
}

const citedMessage = (row: CitedRow) => ({
  authorId: row.authorId,
  author: row.author ? actorData(row.author) : undefined,
  content: row.content,
  createdAt: row.createdAt,
  editedAt: row.editedAt,
});

const resolutionMessage = (run: ResolutionRunRow) => ({
  authorId: run.requestedByMemberId,
  author: run.requestedByMember
    ? actorData({
        id: run.requestedByMember.id,
        kind: "member",
        member: run.requestedByMember,
      })
    : undefined,
  content: run.resolutionNote,
  createdAt: run.createdAt,
  editedAt: null,
});

const citedMessageOf = (post: CitedPostRow, kind: ProvenanceMessageSourceKind) =>
  Match.value(kind).pipe(
    Match.when("post", () => citedMessage(post)),
    Match.when("reply", () => (post.comments ? citedMessage(post.comments) : null)),
    Match.when("resolution_note", () =>
      post.decisions?.sourceRun ? resolutionMessage(post.decisions.sourceRun) : null,
    ),
    Match.exhaustive,
  );

const citationHref = ({ post, kind, ref }: CitationHrefOptions) => {
  const teamSlug = post.team?.slug;
  if (!teamSlug) return undefined;
  if (kind !== "reply") return conversationPath({ postId: post.id, teamSlug });

  return replyPath({
    parentReplyId: post.comments?.repliesToId,
    postId: post.id,
    replyId: ref,
    teamSlug,
  });
};

export const provideZeroCitationData = () =>
  setCitationDataAdapter({
    useCitationSource: (args) => {
      const sourceQuery = useZeroQuery(() => {
        const { kind, ref } = args();

        return queries.citations.citedSource({ kind, ref });
      });

      return fromZeroQuery(
        {
          get current() {
            return sourceQuery.stale ? undefined : sourceQuery.current;
          },
          get details() {
            return sourceQuery.stale ? undefined : sourceQuery.details;
          },
        },
        {
          transformData: (post) => {
            const { kind, ref } = args();

            return {
              message: citedMessageOf(post, kind),
              href: citationHref({ post, kind, ref }),
              postId: post.id,
              teamId: post.teamId,
            };
          },
        },
      );
    },
    useCitationSourcePrefetch: (args) => {
      usePrefetch(() => {
        const { kind, ref } = args();

        return {
          queries: queries.citations.citedSource({ kind, ref }),
          ttl: CITATION_PREFETCH_TTL,
        };
      });
    },
    useCallQuoteSource: (args) =>
      fromZeroQuery(
        useCallOrMirrorReference(() => args().id),
        {
          transformData: ({ kind, row }) => ({
            href: kind === "call" ? callQuoteRecapHref(row, args()) : mirrorSummaryHref(row),
          }),
        },
      ),
    useCallSummarySource: (args) =>
      fromZeroQuery(
        useCallOrMirrorReference(() => args().id),
        {
          transformData: ({ kind, row }) => ({
            title: row.title?.trim() || undefined,
            summary: row.summary,
            href: (kind === "mirror" ? mirrorSummaryHref(row) : quoteSourceHash(args())) ?? null,
          }),
        },
      ),
  });
