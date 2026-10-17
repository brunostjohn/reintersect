import type { QueryResultType } from "@reintersect/database/zero";
import type { ProvenanceMessageSourceKind, QuoteCallSource } from "@reintersect/tiptap/isomorphic";
import {
  chatMessagePath,
  conversationPath,
  dmCallRecapPath,
  replyPath,
} from "@reintersect/effect/schema";
import { quoteSourceHash } from "@reintersect/tiptap/isomorphic/quote/attrs";
import { fromZeroQuery, setCitationDataAdapter } from "@reintersect/tiptap-svelte/adapters";
import { callQuoteRecapHref } from "@reintersect/tiptap-svelte/callQuoteLink";
import { queries } from "@reintersect/zero";
import { usePrefetch, useZero, useZeroQuery } from "@reintersect/zero-svelte";
import { Match, Option, pipe } from "effect";
import { otherPairMemberId } from "$lib/components/calls/dm/dmCallPartner";
import { actorData } from "./actorData";
import {
  type CallOrMirrorReference,
  mirrorSummaryHref,
  useCallOrMirrorReference,
} from "./callReference";

type ActorRow = Parameters<typeof actorData>[0];

type PairCallRow = NonNullable<QueryResultType<typeof queries.calls.dmReference>>;

type CallQuoteReference =
  | CallOrMirrorReference
  | { readonly kind: "pair"; readonly row: PairCallRow };

const CITATION_PREFETCH_TTL = "30s";

const PAIR_CALL_QUOTE_SOURCE = "citation";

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

interface CitedTeamRow {
  readonly slug: string;
}

interface CitedPostRow extends CitedRow {
  readonly id: string;
  readonly teamId: string;
  readonly team?: CitedTeamRow | null;
  readonly decisions?: { readonly sourceRun?: ResolutionRunRow | null } | null;
}

interface CitedChatMessageRow extends CitedRow {
  readonly id: string;
  readonly postId: string | null;
  readonly teamId: string | null;
  readonly repliesToId: string | null;
  readonly team?: CitedTeamRow | null;
  readonly post?: { readonly teamId: string; readonly team?: CitedTeamRow | null } | null;
  readonly streamEntry?: { readonly id: string } | null;
}

type PostSourceKind = Exclude<ProvenanceMessageSourceKind, "reply">;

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

const postCitation = (post: CitedPostRow, kind: PostSourceKind) => ({
  message: Match.value(kind).pipe(
    Match.when("post", () => citedMessage(post)),
    Match.when("resolution_note", () =>
      post.decisions?.sourceRun ? resolutionMessage(post.decisions.sourceRun) : null,
    ),
    Match.exhaustive,
  ),
  href: post.team ? conversationPath({ postId: post.id, teamSlug: post.team.slug }) : undefined,
  postId: post.id,
  teamId: post.teamId,
});

const messageDestination = (message: CitedChatMessageRow) => {
  const teamSlug = message.team?.slug ?? message.post?.team?.slug;

  if (!teamSlug) return { href: undefined, postId: undefined };
  if (!message.postId || message.streamEntry)
    return { href: chatMessagePath({ messageId: message.id, teamSlug }), postId: undefined };

  return {
    href: replyPath({
      parentReplyId: message.repliesToId,
      postId: message.postId,
      replyId: message.id,
      teamSlug,
    }),
    postId: message.postId,
  };
};

const messageCitation = (message: CitedChatMessageRow) => ({
  ...messageDestination(message),
  message: citedMessage(message),
  teamId: message.teamId ?? message.post?.teamId,
});

const isReply = (kind: ProvenanceMessageSourceKind): kind is "reply" => kind === "reply";

interface PairCallQuoteHrefOptions {
  readonly call: PairCallRow;
  readonly source: QuoteCallSource;
  readonly readerMemberId: string | undefined;
}

const pairCallQuoteHref = ({ call, source, readerMemberId }: PairCallQuoteHrefOptions) =>
  pipe(
    Option.fromNullable(readerMemberId),
    Option.flatMapNullable((reader) => otherPairMemberId(call, reader)),
    Option.map((personId) =>
      dmCallRecapPath({
        personId,
        callId: call.id,
        segment: source.fromSeq,
        source: PAIR_CALL_QUOTE_SOURCE,
      }),
    ),
    Option.getOrUndefined,
  );

export const provideZeroCitationData = () =>
  setCitationDataAdapter({
    useCitationSource: (args) => {
      const postQuery = useZeroQuery(() => {
        const { kind, ref } = args();

        return isReply(kind) ? undefined : queries.citations.citedSource({ kind, ref });
      });
      const messageQuery = useZeroQuery(() => {
        const { kind, ref } = args();

        return isReply(kind) ? queries.citations.citedMessage({ ref }) : undefined;
      });

      return fromZeroQuery({
        get current() {
          const { kind } = args();

          if (isReply(kind)) {
            return messageQuery.stale || !messageQuery.current
              ? undefined
              : messageCitation(messageQuery.current);
          }

          return postQuery.stale || !postQuery.current
            ? undefined
            : postCitation(postQuery.current, kind);
        },
        get details() {
          const query = isReply(args().kind) ? messageQuery : postQuery;

          return query.stale ? undefined : query.details;
        },
      });
    },
    useCitationSourcePrefetch: (args) => {
      usePrefetch(() => {
        const { kind, ref } = args();

        return {
          queries: isReply(kind) ? undefined : queries.citations.citedSource({ kind, ref }),
          ttl: CITATION_PREFETCH_TTL,
        };
      });
      usePrefetch(() => {
        const { kind, ref } = args();

        return {
          queries: isReply(kind) ? queries.citations.citedMessage({ ref }) : undefined,
          ttl: CITATION_PREFETCH_TTL,
        };
      });
    },
    useCallQuoteSource: (args) => {
      const z = useZero();
      const circleCall = useCallOrMirrorReference(() => args().id);
      const pairCall = useZeroQuery(() => {
        const { id, postId } = args();

        return postId === null ? queries.calls.dmReference({ callId: id }) : undefined;
      });

      return fromZeroQuery(
        {
          get current(): CallQuoteReference | undefined {
            return pairCall.current ? { kind: "pair", row: pairCall.current } : circleCall.current;
          },
          get details() {
            return args().postId === null ? pairCall.details : circleCall.details;
          },
        },
        {
          transformData: (reference) => ({
            href: Match.value(reference).pipe(
              Match.discriminatorsExhaustive("kind")({
                pair: ({ row }) =>
                  pairCallQuoteHref({
                    call: row,
                    source: args(),
                    readerMemberId: z.context?.memberId,
                  }),
                call: ({ row }) => callQuoteRecapHref(row, args()),
                mirror: ({ row }) => mirrorSummaryHref(row),
              }),
            ),
          }),
        },
      );
    },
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
