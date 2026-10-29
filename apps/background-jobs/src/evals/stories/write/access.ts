import type { StoriesCorpus } from "#evals/stories/corpus/types";
import {
  ParsedStoryGate,
  parseStoryGate,
  StoryAudience,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Array, HashSet, Option } from "effect";
import { gateReaders } from "#evals/stories/corpus/readers";
import { covers } from "#stories/access/covers";
import { Readers } from "#stories/access/types";
import { UNNAMED_PERSON } from "#stories/write/labels";

const WORKSPACE_AUDIENCE = "everyone in the workspace";

const UNNAMED_CIRCLE = "a private circle";

const UNTITLED_AGENT_CHAT = "a private agent chat";

export interface CorpusFilterCoveredOptions {
  readonly corpus: StoriesCorpus;
  readonly audience: StoryAudience;
  readonly gates: ReadonlyArray<Option.Option<StoryGate>>;
}

const sealedCircle = (corpus: StoriesCorpus, gate: StoryGate) =>
  ParsedStoryGate.$match(parseStoryGate(gate), {
    Circle: ({ teamId }) =>
      Array.some(corpus.circles, ({ id, connected }) => id === teamId && connected),
    Pair: () => false,
    AgentChat: () => false,
    Member: () => false,
  });

export const corpusFilterCovered = ({ corpus, audience, gates }: CorpusFilterCoveredOptions) => {
  const audienceReaders = StoryAudience.$match(audience, {
    Workspace: () => Readers.AllActiveMembers(),
    Gated: ({ gate }) =>
      Readers.Members({ memberIds: HashSet.fromIterable(gateReaders(corpus, gate)) }),
  });
  const audienceSealed = StoryAudience.$match(audience, {
    Workspace: () => false,
    Gated: ({ gate }) => sealedCircle(corpus, gate),
  });

  return Array.filter(gates, (gate) =>
    covers({
      audienceReaders,
      audienceSealed,
      gateReaders: Option.map(gate, (each) => HashSet.fromIterable(gateReaders(corpus, each))),
    }),
  );
};

const memberName = (corpus: StoriesCorpus, memberId: string) =>
  Option.getOrElse(
    Option.map(
      Array.findFirst(corpus.members, ({ id }) => id === memberId),
      ({ name }) => name,
    ),
    () => UNNAMED_PERSON,
  );

const gateLabelOf = (corpus: StoriesCorpus, gate: StoryGate) =>
  ParsedStoryGate.$match(parseStoryGate(gate), {
    Circle: ({ teamId }) =>
      Option.getOrElse(
        Option.map(
          Array.findFirst(corpus.circles, ({ id }) => id === teamId),
          ({ name }) => name,
        ),
        () => UNNAMED_CIRCLE,
      ),
    Pair: ({ memberAId, memberBId }) =>
      `${memberName(corpus, memberAId)} and ${memberName(corpus, memberBId)}`,
    AgentChat: ({ agentConversationId }) =>
      Option.getOrElse(
        Option.map(
          Array.findFirst(corpus.agentChats, ({ id }) => id === agentConversationId),
          ({ title }) => title,
        ),
        () => UNTITLED_AGENT_CHAT,
      ),
    Member: ({ memberId }) => memberName(corpus, memberId),
  });

export interface CorpusPassLabelsOptions {
  readonly corpus: StoriesCorpus;
  readonly audience: StoryAudience;
  readonly gates: ReadonlyArray<StoryGate>;
}

export const corpusPassLabels = ({ corpus, audience, gates }: CorpusPassLabelsOptions) => {
  const audienceGate = StoryAudience.$match(audience, {
    Workspace: () => Array.empty<StoryGate>(),
    Gated: ({ gate }) => [gate],
  });
  const labels = {
    people: new Map(Array.map(corpus.members, ({ id, name }) => [id, name] as const)),
    gates: new Map(
      Array.map(
        Array.dedupe([...audienceGate, ...gates]),
        (gate) => [gate, gateLabelOf(corpus, gate)] as const,
      ),
    ),
  };

  return {
    audienceLabel: StoryAudience.$match(audience, {
      Workspace: () => WORKSPACE_AUDIENCE,
      Gated: ({ gate }) =>
        ParsedStoryGate.$is("Circle")(parseStoryGate(gate))
          ? `everyone in ${gateLabelOf(corpus, gate)}`
          : gateLabelOf(corpus, gate),
    }),
    labels,
  };
};
