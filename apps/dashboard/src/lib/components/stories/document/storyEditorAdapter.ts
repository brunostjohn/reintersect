import type { StoryGateCommand } from "@reintersect/backend/client";
import type { StoryEditorAdapter, StoryGateTarget } from "@reintersect/tiptap-svelte";
import type { StoryByIdResult } from "@reintersect/zero";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { setStoryEditorAdapter } from "@reintersect/tiptap-svelte";
import { fromZeroQuery } from "@reintersect/tiptap-svelte/adapters";
import { mutators, queries } from "@reintersect/zero";
import { createMutation } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { toast } from "svelte-sonner";
import { getStoryRunsQuery } from "$lib/components/stories/storyOpenQueries";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { eq, StoriesCollabRPCClient } from "$lib/effect";
import { useAgentNoun } from "$lib/preferences";
import { provideStoryCitationAnalytics } from "./storyCitationAnalytics";
import { useStoryGateChoices } from "./storyGateChoices.svelte";
import { storyGateFailure } from "./storyGateFailure";
import { useStoryGateLabel } from "./storyGateLabels.svelte";
import { hasOpenStoryRun, latestStoryRun } from "./storyRuns";

type StoryAudienceRow = Pick<NonNullable<StoryByIdResult>, "audienceKind">;

type StoryLiveSlots = Pick<StoryEditorAdapter, "liveBlock" | "messageRun">;

export interface ProvideStoryEditorAdapterOptions {
  readonly storyId: string;
  readonly story: () => StoryAudienceRow | undefined;
  readonly live?: StoryLiveSlots;
}

export const provideStoryEditorAdapter = ({
  storyId,
  story,
  live,
}: ProvideStoryEditorAdapterOptions) => {
  const agentNoun = useAgentNoun();

  provideStoryCitationAnalytics(storyId);

  const now = Date.now();
  const runs = useZeroQuery(() => getStoryRunsQuery({ storyId, now }), { ttl: "1m" });
  const org = useZeroQuery(() =>
    story()?.audienceKind === "workspace" ? queries.orgs.current() : undefined,
  );
  const react = useZeroMutation(() => ({
    mutator: mutators.stories.react,
    errorMessage: m.stories_page_react_failed(),
  }));
  const ask = useZeroMutation(() => ({
    mutator: mutators.stories.ask,
    errorMessage: m.stories_page_ask_failed({ agent: agentNoun.title }),
  }));
  const steer = useZeroMutation(() => ({
    mutator: mutators.stories.steer,
    errorMessage: m.stories_page_steer_failed(),
  }));
  const retryRun = useZeroMutation(() => ({
    mutator: mutators.stories.retryRun,
    errorMessage: m.stories_page_retry_failed(),
  }));
  const gateCommand = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (command: StoryGateCommand) {
        const client = yield* StoriesCollabRPCClient;

        return yield* client.StoryGateCommand({ storyId, command });
      }),
      onSuccess: ({ applied }: { readonly applied: boolean }, command: StoryGateCommand) => {
        if (!applied) toast.error(storyGateFailure(command));
      },
      onError: (_error: unknown, command: StoryGateCommand) => {
        toast.error(storyGateFailure(command));
      },
    }),
  );

  const changeGate = (tag: StoryGateCommand["_tag"]) => (target: StoryGateTarget) =>
    gateCommand.mutate(
      tag === "widen"
        ? { _tag: "widen", writeId: createId(), ...target, confirmed: true }
        : { _tag: "narrow", writeId: createId(), ...target },
    );

  setStoryEditorAdapter({
    storyId,
    get audienceLabel() {
      return org.current?.name ?? "";
    },
    useGateLabel: useStoryGateLabel,
    useGateChoices: useStoryGateChoices,
    agentNoun,
    narrowGate: changeGate("narrow"),
    widenGate: changeGate("widen"),
    ask: ({ blockId, prompt, gate }) => {
      if (hasOpenStoryRun(runs.current ?? [], blockId)) return;

      void ask.mutate({
        runId: createId(),
        storyId,
        blockId,
        prompt,
        gate,
        createdAt: Date.now(),
      });
    },
    retry: ({ runId }) => {
      void retryRun.mutate({ runId, newRunId: createId() });
    },
    steer: ({ anchor, instruction, gate }) => {
      void steer.mutate({
        runId: createId(),
        storyId,
        anchor,
        instruction,
        gate,
        createdAt: Date.now(),
      });
    },
    react: ({ anchor, emoji, gate }) => {
      void react.mutate({ id: createId(), storyId, emoji, createdAt: Date.now(), anchor, gate });
    },
    runFor: (blockId) =>
      fromZeroQuery({
        get current() {
          return latestStoryRun(runs.current ?? [], blockId());
        },
        get details() {
          return runs.details;
        },
        get stale() {
          return runs.stale;
        },
      }),
    ...live,
  });

  return { runs };
};
