import type { FoundPerson } from "@reintersect/agent-memory";
import type {
  SearchAnswerFact,
  SearchAnswerLink,
  SearchAnswerPassage,
  SearchAnswerPerson,
} from "@reintersect/agent-memory/prompts";
import type { MemoryKind } from "@reintersect/agent-memory/schema";
import type { AgentMessageHit } from "@reintersect/effect/services";
import type {
  SearchAnswerCitation,
  SearchAnswerDecisionCitation,
  SearchAnswerLinkCitation,
} from "#schema/index";
import type { LinkHit } from "#searchAnswer/links";
import { parseAnswerCitations } from "@reintersect/agent-memory/prompts";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { agentMessagePermalink } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, HashMap, Option, pipe } from "effect";

const MILLIS_PER_SECOND = 1000;
const PERSON_FACT_LIMIT = 2;
const PERSON_RELATION_LIMIT = 3;

export interface SearchAnswerMemorySource {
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

export interface SearchAnswerSourcesOptions {
  readonly conversations: ReadonlyArray<AgentMessageHit>;
  readonly decisions: HashMap.HashMap<string, SearchAnswerDecision>;
  readonly links: ReadonlyArray<LinkHit>;
  readonly memories: ReadonlyArray<SearchAnswerMemory>;
  readonly people: ReadonlyArray<FoundPerson>;
  readonly teamSlugs: HashMap.HashMap<string, string>;
}

const linkedSource = (sources: ReadonlyArray<SearchAnswerMemorySource>) =>
  pipe(
    Array.findFirst(sources, ({ permalink }) => permalink !== null),
    Option.orElse(() => Array.head(sources)),
  );

const memorySource = (
  sources: ReadonlyArray<SearchAnswerMemorySource>,
): { readonly sourceLabel: string | null; readonly permalink: string | null } =>
  pipe(
    linkedSource(sources),
    Option.match({
      onNone: () => ({ sourceLabel: null, permalink: null }),
      onSome: ({ label, permalink }) => ({ sourceLabel: label, permalink }),
    }),
  );

const linkedConversation = (hit: AgentMessageHit, teamSlugs: HashMap.HashMap<string, string>) =>
  pipe(
    agentMessagePermalink({
      conversationId: hit.conversationId,
      kind: hit.kind,
      messageId: hit.messageId,
      parentReplyId: hit.parentReplyId,
      teamSlug: Option.getOrNull(HashMap.get(teamSlugs, hit.conversationId)),
    }),
    Option.map((permalink) => ({ hit, permalink })),
  );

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
  conversations,
  decisions,
  links,
  memories,
  people,
  teamSlugs,
}: SearchAnswerSourcesOptions) => {
  const linked = Array.filterMap(conversations, (hit) => linkedConversation(hit, teamSlugs));
  const factMemories: ReadonlyArray<SearchAnswerMemory> = Array.dedupeWith(
    [...memories, ...personFacts(people)],
    (left, right) => left.id === right.id,
  );

  return {
    candidates: HashMap.fromIterable<string, SearchAnswerCitation>([
      ...factMemories.map(
        (memory) => [`m:${memory.id}`, memoryCitation(memory, decisions)] as const,
      ),
      ...linked.map(
        ({ hit, permalink }) =>
          [
            `c:${hit.conversationId}`,
            {
              kind: "conversation",
              conversationId: hit.conversationId,
              title: hit.title,
              snippet: hit.snippet,
              permalink,
              date: hit.date * MILLIS_PER_SECOND,
            } satisfies SearchAnswerCitation,
          ] as const,
      ),
      ...links.map((link) => [`l:${link.connectorResourceId}`, linkCitation(link)] as const),
    ]),
    facts: factMemories.map(
      ({ createdAt, id, text }): SearchAnswerFact => ({
        date: Math.floor(createdAt.getTime() / MILLIS_PER_SECOND),
        id,
        text,
      }),
    ),
    passages: linked.map(
      ({ hit }): SearchAnswerPassage => ({
        date: hit.date,
        id: hit.conversationId,
        snippet: hit.snippet,
        title: hit.title,
      }),
    ),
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
