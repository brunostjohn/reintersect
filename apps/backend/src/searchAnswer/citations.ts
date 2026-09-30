import type {
  FoundPerson,
  MemoryProvenanceLink,
  MemorySourceLinkKind,
  MemorySubject,
} from "@reintersect/agent-memory";
import type {
  SearchAnswerFact,
  SearchAnswerLink,
  SearchAnswerPassage,
  SearchAnswerPerson,
} from "@reintersect/agent-memory/prompts";
import type { MemoryKind } from "@reintersect/agent-memory/schema";
import type { AgentMessageHit, CallHit } from "@reintersect/effect/services";
import type {
  SearchAnswerCitation,
  SearchAnswerDecisionCitation,
  SearchAnswerLinkCitation,
} from "#schema/index";
import type { LinkHit } from "#searchAnswer/links";
import { memorySourceLabel, memorySourcePermalink } from "@reintersect/agent-memory";
import { parseAnswerCitations } from "@reintersect/agent-memory/prompts";
import { agentConversationAccessibleBy, teamAccessibleBy } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { agentMessagePermalink, callHitPermalink } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, HashMap, Option, pipe } from "effect";

const MILLIS_PER_SECOND = 1000;
const PERSON_FACT_LIMIT = 2;
const PERSON_RELATION_LIMIT = 3;

export interface SearchAnswerMemorySource {
  readonly kind: MemorySourceLinkKind;
  readonly label: string;
  readonly permalink: string | null;
}

export interface SearchAnswerMemory {
  readonly createdAt: Date;
  readonly id: string;
  readonly kind: MemoryKind;
  readonly sources: ReadonlyArray<SearchAnswerMemorySource>;
  readonly text: string;
}

export interface SearchAnswerDecision {
  readonly decisionId: string;
  readonly postId: string;
  readonly teamSlug: string;
  readonly title: string;
}

export interface ConversationTarget {
  readonly postId: string;
  readonly teamSlug: string;
}

export interface SearchAnswerSourcesOptions {
  readonly calls: ReadonlyArray<CallHit>;
  readonly conversations: ReadonlyArray<AgentMessageHit>;
  readonly decisions: HashMap.HashMap<string, SearchAnswerDecision>;
  readonly links: ReadonlyArray<LinkHit>;
  readonly memories: ReadonlyArray<SearchAnswerMemory>;
  readonly people: ReadonlyArray<FoundPerson>;
  readonly targets: HashMap.HashMap<string, ConversationTarget>;
}

export const readableSourceWhere = (subject: MemorySubject) => ({
  OR: [
    { conversationId: null, postId: null, callId: null },
    { conversation: agentConversationAccessibleBy(subject) },
    { post: { team: teamAccessibleBy(subject) } },
    { call: { team: teamAccessibleBy(subject) } },
  ],
});

export interface SourceLinkRow extends MemoryProvenanceLink {
  readonly observedAt: Date;
  readonly quote: string | null;
}

export const sourceCitation = (link: SourceLinkRow) => ({
  permalink: Option.getOrNull(memorySourcePermalink(link)),
  sourceLabel: memorySourceLabel(link),
  quote: link.quote,
});

const linkedSource = (sources: ReadonlyArray<SearchAnswerMemorySource>) =>
  pipe(
    Array.findFirst(sources, ({ permalink }) => permalink !== null),
    Option.orElse(() => Array.head(sources)),
  );

interface MemorySourceFields {
  readonly sourceLabel: string | null;
  readonly sourceKind: MemorySourceLinkKind | null;
  readonly permalink: string | null;
}

const memorySource = (sources: ReadonlyArray<SearchAnswerMemorySource>) =>
  pipe(
    linkedSource(sources),
    Option.match({
      onNone: (): MemorySourceFields => ({ sourceLabel: null, sourceKind: null, permalink: null }),
      onSome: ({ kind, label, permalink }): MemorySourceFields => ({
        sourceLabel: label,
        sourceKind: kind,
        permalink,
      }),
    }),
  );

interface LinkedPassage {
  readonly citation: SearchAnswerCitation;
  readonly passage: SearchAnswerPassage;
}

const linkedConversation = (
  hit: AgentMessageHit,
  targets: HashMap.HashMap<string, ConversationTarget>,
) =>
  pipe(
    agentMessagePermalink({
      conversationId: hit.conversationId,
      kind: hit.kind,
      messageId: hit.messageId,
      parentReplyId: hit.parentReplyId,
      teamSlug: Option.getOrNull(
        Option.map(HashMap.get(targets, hit.conversationId), ({ teamSlug }) => teamSlug),
      ),
    }),
    Option.map(
      (permalink): LinkedPassage => ({
        citation: {
          kind: "conversation",
          conversationId: hit.conversationId,
          conversationKind: hit.kind,
          title: hit.title,
          snippet: hit.snippet,
          permalink,
          date: hit.date * MILLIS_PER_SECOND,
        },
        passage: { date: hit.date, id: hit.conversationId, snippet: hit.snippet, title: hit.title },
      }),
    ),
  );

const linkedCall = (hit: CallHit): LinkedPassage => ({
  citation: {
    kind: "conversation",
    conversationId: hit.callId,
    conversationKind: "call",
    title: hit.title,
    snippet: hit.snippet,
    permalink: callHitPermalink(hit),
    date: hit.date,
  },
  passage: {
    date: Math.floor(hit.date / MILLIS_PER_SECOND),
    id: hit.callId,
    snippet: hit.snippet,
    title: hit.title,
  },
});

export const decisionCitation = ({
  decisionId,
  postId,
  teamSlug,
  title,
}: SearchAnswerDecision): SearchAnswerDecisionCitation => ({
  kind: "decision",
  decisionId,
  postId,
  teamSlug,
  title,
  permalink: getConversationPermalink({ origin: appUrl, postId, teamSlug }),
});

const memoryCitation = (
  { createdAt, id, kind, sources, text }: SearchAnswerMemory,
  decisions: HashMap.HashMap<string, SearchAnswerDecision>,
): SearchAnswerCitation =>
  pipe(
    HashMap.get(decisions, id),
    Option.match({
      onNone: (): SearchAnswerCitation => ({
        kind: "memory",
        memoryId: id,
        memoryKind: kind,
        text,
        recordedOn: createdAt.getTime(),
        ...memorySource(sources),
      }),
      onSome: decisionCitation,
    }),
  );

const linkCitation = ({
  connectorResourceId,
  favicon,
  siteName,
  snippet,
  title,
  url,
  webPageId,
}: LinkHit): SearchAnswerLinkCitation => ({
  kind: "link",
  connectorResourceId,
  webPageId,
  url,
  title,
  siteName,
  ...(snippet.length === 0 ? {} : { snippet }),
  ...(favicon === undefined ? {} : { favicon }),
});

const personFacts = (people: ReadonlyArray<FoundPerson>) =>
  Array.flatMap(people, ({ facts }) => Array.take(facts, PERSON_FACT_LIMIT));

const answerPerson = ({ name, relations }: FoundPerson) =>
  pipe(
    Array.take(relations, PERSON_RELATION_LIMIT),
    Array.map(({ object, relation }) => ({ object, relation })),
    Option.liftPredicate(Array.isNonEmptyReadonlyArray),
    Option.map((taken): SearchAnswerPerson => ({ name, relations: taken })),
  );

export const searchAnswerSources = ({
  calls,
  conversations,
  decisions,
  links,
  memories,
  people,
  targets,
}: SearchAnswerSourcesOptions) => {
  const linked = [
    ...Array.filterMap(conversations, (hit) => linkedConversation(hit, targets)),
    ...Array.map(calls, linkedCall),
  ];
  const factMemories: ReadonlyArray<SearchAnswerMemory> = Array.dedupeWith(
    [...memories, ...personFacts(people)],
    (left, right) => left.id === right.id,
  );

  return {
    candidates: HashMap.fromIterable<string, SearchAnswerCitation>([
      ...factMemories.map(
        (memory) => [`m:${memory.id}`, memoryCitation(memory, decisions)] as const,
      ),
      ...linked.map(({ citation, passage }) => [`c:${passage.id}`, citation] as const),
      ...links.map((link) => [`l:${link.connectorResourceId}`, linkCitation(link)] as const),
    ]),
    facts: factMemories.map(
      ({ createdAt, id, text }): SearchAnswerFact => ({
        date: Math.floor(createdAt.getTime() / MILLIS_PER_SECOND),
        id,
        text,
      }),
    ),
    passages: linked.map(({ passage }) => passage),
    links: links.map(
      ({ connectorResourceId, siteName, snippet, title }): SearchAnswerLink => ({
        id: connectorResourceId,
        siteName,
        snippet,
        title,
      }),
    ),
    people: Array.filterMap(people, answerPerson),
  };
};

export interface SearchAnswerCitationsOptions {
  readonly answer: string;
  readonly candidates: HashMap.HashMap<string, SearchAnswerCitation>;
}

export const searchAnswerCitations = ({ answer, candidates }: SearchAnswerCitationsOptions) => {
  const parsed = parseAnswerCitations(answer);

  return {
    answer: parsed.answer,
    citations: Array.filterMap(parsed.keys, (key) => HashMap.get(candidates, key)),
  };
};
