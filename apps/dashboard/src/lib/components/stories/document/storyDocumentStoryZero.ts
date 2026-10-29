import type { StoryGate } from "@reintersect/effect/schema";
import type { ReactiveQuery, StoryEditorAdapter, StoryGateLabel } from "@reintersect/tiptap-svelte";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import { Match } from "effect";
import { COMPLETE, UNKNOWN } from "$lib/components/agents/storyZero";
import { AGENT_NOUN_FORMS } from "$lib/preferences/agentNoun.svelte";
import { DOCUMENT_STORY_ID, DOCUMENT_WORKSPACE, documentGateLabel } from "./storyDocumentFixtures";

export interface DocumentStoryZeroOptions {
  readonly runs: ReadonlyArray<unknown>;
  readonly reactions: ReadonlyArray<unknown>;
}

const settled = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });

export const documentStoryViews = ({ runs, reactions }: DocumentStoryZeroOptions) => {
  const runsView = settled(runs);
  const reactionsView = settled(reactions);
  const unknownView: StoryZeroView = { current: undefined, details: UNKNOWN };

  return (queryName: string | undefined) =>
    Match.value(queryName ?? "").pipe(
      Match.when("stories.myRuns", () => runsView),
      Match.when("stories.reactions", () => reactionsView),
      Match.orElse(() => unknownView),
    );
};

const gateLabelQuery = (gate: () => StoryGate): ReactiveQuery<StoryGateLabel> => ({
  get current() {
    return documentGateLabel(gate());
  },
  get status() {
    return documentGateLabel(gate()) === undefined ? "notFound" : "complete";
  },
  stale: false,
  error: undefined,
  details: { source: "static" },
});

export const documentStoryAdapter: StoryEditorAdapter = {
  storyId: DOCUMENT_STORY_ID,
  audienceLabel: DOCUMENT_WORKSPACE,
  useGateLabel: gateLabelQuery,
  agentNoun: AGENT_NOUN_FORMS.agent,
};
