<script lang="ts">
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { ChatMessageRow, ProactiveFeedback } from "$lib/components/circleChat/types";
  import type { ProactiveScenario, ProactiveStoryState } from "./proactiveStoryFixtures";
  import { ProactiveFeedbackSchema } from "@reintersect/effect/schema";
  import { Array, Option, Schema } from "effect";
  import { untrack } from "svelte";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { MACHINE_STORY_TEAM, MACHINE_STORY_VIEWER } from "./machineStoryFixtures";
  import ProactiveStoryScene from "./ProactiveStoryScene.svelte";
  import { proactiveStoryView } from "./proactiveRichStoryFixtures";
  import { proactiveRows } from "./proactiveStoryFixtures";

  interface Response {
    readonly proactiveId: string;
    readonly feedback?: ProactiveFeedback | undefined;
    readonly dismiss: boolean;
  }

  interface Props {
    scenario?: ProactiveScenario;
    status?: ProactiveStoryState;
    theme?: StoryTheme;
    width?: StoryWidth;
    run?: "ready" | "fails";
  }

  const { scenario = "all", status = "open", theme, width = "main", run }: Props = $props();

  const CONNECTED_AT = Date.now() - 86_400_000;

  const DismissArgs = Schema.Struct({
    proactiveId: Schema.String,
    feedback: Schema.optional(ProactiveFeedbackSchema),
    dismiss: Schema.optional(Schema.Boolean),
  });

  let rows: ReadonlyArray<ChatMessageRow> = $state.raw(
    untrack(() => proactiveRows(scenario, status)),
  );

  const respond = ({ proactiveId, feedback, dismiss }: Response) => {
    rows = Array.map(rows, (row) =>
      row.proactive?.id === proactiveId
        ? {
            ...row,
            proactive: {
              ...row.proactive,
              dismissed: row.proactive.dismissed || dismiss,
              feedback: feedback ?? row.proactive.feedback,
            },
          }
        : row,
    );
  };

  const runView = (queryName: string | undefined, args: unknown) => {
    if (queryName === "ai.modelProviders") {
      return {
        current: [
          {
            provider: "AnthropicClaudeCode",
            accountEmail: "story@reintersect.com",
            createdAt: CONNECTED_AT,
            refreshFailedAt: null,
          },
        ],
        details: COMPLETE,
      };
    }
    if (queryName === "circles.findBySlug") {
      return {
        current: { id: MACHINE_STORY_TEAM.id, emoji: "🚀", name: "Launch" },
        details: COMPLETE,
      };
    }

    return proactiveStoryView(queryName, args);
  };

  const mutate = ({ mutatorName, args }: StoryZeroMutation) => {
    const decoded = Schema.decodeUnknownOption(DismissArgs)(args);

    if (mutatorName === "circleChat.dismissProactive" && Option.isSome(decoded)) {
      respond({ ...decoded.value, dismiss: decoded.value.dismiss ?? true });
    }

    return Promise.resolve();
  };
</script>

<ChatStoryProvider
  viewFor={run === undefined ? proactiveStoryView : runView}
  {mutate}
  memberId={MACHINE_STORY_VIEWER}
  team={MACHINE_STORY_TEAM}
  {theme}
  {width}
>
  <div
    class="mx-auto w-full max-w-3xl overflow-hidden rounded-lg border border-border/70 pt-2"
    data-proactive-story={scenario}
  >
    <ProactiveStoryScene {rows} {run} />
  </div>
</ChatStoryProvider>
