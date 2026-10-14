import type {
  ChannelKindQuestion,
  ChannelKindVerdict,
  ChannelShape,
} from "@reintersect/chat-import/channelKind";
import type { FixtureChannel, FixtureWorkspace } from "#evals/chatImport/channelKind/types";
import { channelShape, decideChannelKind } from "@reintersect/chat-import/channelKind";
import { Array, Option } from "effect";
import { CHANNEL_KIND_WORKSPACES } from "#evals/chatImport/channelKind/workspaces";

export const CHANNEL_KIND_CORPUS_VERSION = "2026-10-12.1";

export const MIN_CORPUS_CHANNELS = 30;

export interface CorpusChannel {
  readonly id: string;
  readonly workspace: FixtureWorkspace;
  readonly fixture: FixtureChannel;
  readonly shape: ChannelShape | null;
  readonly verdict: ChannelKindVerdict;
}

const shapeOf = ({ messages }: FixtureChannel) =>
  Array.isNonEmptyReadonlyArray(messages) ? channelShape(messages) : null;

export const corpusChannels = (
  workspaces: ReadonlyArray<FixtureWorkspace> = CHANNEL_KIND_WORKSPACES,
): ReadonlyArray<CorpusChannel> =>
  Array.flatMap(workspaces, (workspace) =>
    Array.map(workspace.channels, (fixture) => {
      const shape = shapeOf(fixture);

      return {
        id: `${workspace.id}/${fixture.name}`,
        workspace,
        fixture,
        shape,
        verdict: decideChannelKind({
          name: fixture.name,
          providerKind: fixture.providerKind,
          memberCount: fixture.memberCount,
          postingRestricted: fixture.postingRestricted,
          shape,
        }),
      };
    }),
  );

export const questionFor = ({
  id,
  fixture,
  shape,
  verdict,
}: CorpusChannel): ChannelKindQuestion => ({
  handle: id,
  name: fixture.name,
  purpose: fixture.purpose,
  memberCount: fixture.memberCount,
  nameHint: verdict._tag === "Undecided" && verdict.nameHint,
  shape,
});

export const corpusProblems = (channels: ReadonlyArray<CorpusChannel>) => {
  const ids = Array.map(channels, ({ id }) => id);
  const labelled = (label: FixtureChannel["expected"]) =>
    Array.filter(channels, ({ fixture }) => fixture.expected === label).length;
  const asked = Array.filter(channels, ({ verdict }) => verdict._tag === "Undecided").length;

  return Array.getSomes([
    Option.liftPredicate(
      `the corpus has ${channels.length} channels, fewer than ${MIN_CORPUS_CHANNELS}`,
      () => channels.length < MIN_CORPUS_CHANNELS,
    ),
    Option.liftPredicate("two channels share an id", () => Array.dedupe(ids).length !== ids.length),
    Option.liftPredicate(
      "the corpus needs both chat and conversations-only channels",
      () => labelled("chat") === 0 || labelled("posts") === 0,
    ),
    Option.liftPredicate(
      "no channel reaches the model question, so a run would measure nothing",
      () => asked === 0,
    ),
    Option.liftPredicate("a channel has no written reason for its label", () =>
      Array.some(channels, ({ fixture }) => fixture.why.trim() === ""),
    ),
  ]);
};
