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
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import MachineStoryRows from "./MachineStoryRows.svelte";
  import { citationView, MACHINE_STORY_TEAM, MACHINE_STORY_VIEWER } from "./machineStoryFixtures";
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
  }

  const { scenario = "all", status = "open", theme, width = "main" }: Props = $props();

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

  const mutate = ({ mutatorName, args }: StoryZeroMutation) => {
    const decoded = Schema.decodeUnknownOption(DismissArgs)(args);

    if (mutatorName === "circleChat.dismissProactive" && Option.isSome(decoded)) {
      respond({ ...decoded.value, dismiss: decoded.value.dismiss ?? true });
    }

    return Promise.resolve();
  };
</script>

<ChatStoryProvider
  viewFor={citationView}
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
    <MachineStoryRows {rows} />
  </div>
</ChatStoryProvider>
