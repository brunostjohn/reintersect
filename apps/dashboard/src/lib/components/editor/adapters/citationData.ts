import type { QueryResultType } from "@reintersect/database/zero";
import type { ProvenanceMessageSourceKind, QuoteCallSource } from "@reintersect/tiptap/isomorphic";
import { m } from "@reintersect/copy/messages";
import {
  chatMessagePath,
  conversationPath,
  dmCallRecapPath,
  replyPath,
} from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { quoteSourceHash } from "@reintersect/tiptap/isomorphic/quote/attrs";
import {
  type CitationSourceArgs,
  fromZeroQuery,
  setCitationDataAdapter,
} from "@reintersect/tiptap-svelte/adapters";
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
import { agentMessageCitation, dmMessageCitation } from "./privateChatCitations";

type ActorRow = Parameters<typeof actorData>[0];

type PairCallRow = NonNullable<QueryResultType<typeof queries.calls.dmReference>>;

type CodingSessionRow = NonNullable<QueryResultType<typeof queries.citations.citedCodingSession>>;

type CallQuoteReference =
  | CallOrMirrorReference
  | { readonly kind: "pair"; readonly row: PairCallRow };

const CITATION_PREFETCH_TTL = "30s";

const PAIR_CALL_QUOTE_SOURCE = "citation";

const CODING_SESSIONS_PATH = "/settings/agents/memory";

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

type CitedPostKind = "post" | "resolution_note";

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

const postCitation = (post: CitedPostRow, kind: CitedPostKind) => ({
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

const citationReader = Match.type<ProvenanceMessageSourceKind>().pipe(
  Match.whenOr("reply", "chat_message", () => "message" as const),
  Match.when("coding_session", () => "codingSession" as const),
  Match.when("dm_message", () => "dmMessage" as const),
  Match.when("agent_message", () => "agentMessage" as const),
  Match.orElse(() => "post" as const),
);

const citedMessageQuery = ({ kind, ref }: CitationSourceArgs) =>
  citationReader(kind) === "message" ? queries.citations.citedMessage({ ref }) : undefined;

const citedDmMessageQuery = ({ kind, ref }: CitationSourceArgs) =>
  citationReader(kind) === "dmMessage" ? queries.people.messageWithPeople({ id: ref }) : undefined;

const citedAgentMessageQuery = ({ kind, ref }: CitationSourceArgs) =>
  citationReader(kind) === "agentMessage"
    ? queries.citations.citedAgentMessage({ ref })
    : undefined;

const codingSessionLine = ({ repositoryFullName, branch }: CodingSessionRow) =>
  Option.match(Option.fromNullable(repositoryFullName), {
    onNone: () =>
      Option.match(Option.fromNullable(branch), {
        onNone: () => m.editor_provenance_coding_session_no_repository(),
        onSome: (name) => m.editor_provenance_coding_session_branch({ branch: name }),
      }),
    onSome: (repository) =>
      Option.match(Option.fromNullable(branch), {
        onNone: () => m.editor_provenance_coding_session_repository({ repository }),
        onSome: (name) =>
          m.editor_provenance_coding_session_repository_branch({ repository, branch: name }),
      }),
  });

const codingSessionCitation = (session: CodingSessionRow) => ({
  message: {
    authorId: session.memberId,
    author: session.member
      ? actorData({ id: session.memberId, kind: "member", member: session.member })
      : undefined,
    content: textDocument(codingSessionLine(session)),
    createdAt: session.lastEventAt,
    editedAt: null,
  },
  href: CODING_SESSIONS_PATH,
});

const citedCodingSessionQuery = ({ kind, ref }: CitationSourceArgs) =>
  citationReader(kind) === "codingSession"
    ? queries.citations.citedCodingSession({ ref })
    : undefined;

const citedPostKind = Match.type<ProvenanceMessageSourceKind>().pipe(
  Match.when("post", () => Option.some<CitedPostKind>("post")),
  Match.whenOr("resolution_note", "decision", () => Option.some<CitedPostKind>("resolution_note")),
  Match.orElse(() => Option.none<CitedPostKind>()),
);

const citedSourceQuery = ({ kind, ref }: CitationSourceArgs) =>
  Option.getOrUndefined(
    Option.map(citedPostKind(kind), (postKind) =>
      queries.citations.citedSource({ kind: postKind, ref }),
    ),
  );

const postCitationOf = (kind: ProvenanceMessageSourceKind, post: CitedPostRow | undefined) =>
  Option.getOrUndefined(
    Option.flatMap(citedPostKind(kind), (postKind) =>
      Option.map(Option.fromNullable(post), (row) => postCitation(row, postKind)),
    ),
  );

const settledDetails = <Details>(query: { readonly stale: boolean; readonly details: Details }) =>
  query.stale ? undefined : query.details;

const settledCitation = <Row, Citation>(
  query: { readonly stale: boolean; readonly current: Row | undefined },
  citationOf: (row: Row) => Citation,
) => (query.stale || !query.current ? undefined : citationOf(query.current));

const UNCITABLE_DETAILS = { type: "complete" } as const;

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
      const z = useZero();
      const postQuery = useZeroQuery(() => citedSourceQuery(args()));
      const messageQuery = useZeroQuery(() => citedMessageQuery(args()));
      const codingSessionQuery = useZeroQuery(() => citedCodingSessionQuery(args()));
      const dmMessageQuery = useZeroQuery(() => citedDmMessageQuery(args()));
      const agentMessageQuery = useZeroQuery(() => citedAgentMessageQuery(args()));

      return fromZeroQuery({
        get current() {
          const { kind } = args();

          return Match.value(citationReader(kind)).pipe(
            Match.when("message", () => settledCitation(messageQuery, messageCitation)),
            Match.when("codingSession", () =>
              settledCitation(codingSessionQuery, codingSessionCitation),
            ),
            Match.when("dmMessage", () =>
              settledCitation(dmMessageQuery, (message) =>
                dmMessageCitation({ message, readerMemberId: z.context?.memberId }),
              ),
            ),
            Match.when("agentMessage", () =>
              settledCitation(agentMessageQuery, agentMessageCitation),
            ),
            Match.when("post", () =>
              postQuery.stale ? undefined : postCitationOf(kind, postQuery.current),
            ),
            Match.exhaustive,
          );
        },
        get details() {
          const { kind } = args();

          return Match.value(citationReader(kind)).pipe(
            Match.when("message", () => settledDetails(messageQuery)),
            Match.when("codingSession", () => settledDetails(codingSessionQuery)),
            Match.when("dmMessage", () => settledDetails(dmMessageQuery)),
            Match.when("agentMessage", () => settledDetails(agentMessageQuery)),
            Match.when("post", () =>
              Option.isNone(citedPostKind(kind)) ? UNCITABLE_DETAILS : settledDetails(postQuery),
            ),
            Match.exhaustive,
          );
        },
      });
    },
    useCitationSourcePrefetch: (args) => {
      usePrefetch(() => ({ queries: citedSourceQuery(args()), ttl: CITATION_PREFETCH_TTL }));
      usePrefetch(() => ({ queries: citedMessageQuery(args()), ttl: CITATION_PREFETCH_TTL }));
      usePrefetch(() => ({
        queries: citedCodingSessionQuery(args()),
        ttl: CITATION_PREFETCH_TTL,
      }));
      usePrefetch(() => ({ queries: citedDmMessageQuery(args()), ttl: CITATION_PREFETCH_TTL }));
      usePrefetch(() => ({
        queries: citedAgentMessageQuery(args()),
        ttl: CITATION_PREFETCH_TTL,
      }));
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
