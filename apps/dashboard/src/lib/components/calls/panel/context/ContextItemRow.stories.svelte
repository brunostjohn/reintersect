<script module lang="ts">
  import type { StoryDoItAnswer } from "$lib/components/calls/stories/liveFixtures";
  import type { CallDoIt, CallLiveItem, DoItStart } from "$lib/components/calls/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import { PANEL_FLOOR_PX } from "$lib/components/calls/panel/panelSizing";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import ContextItemRow from "./ContextItemRow.svelte";
  import {
    STORY_ITEM_DO_ITS,
    STORY_ITEMS,
    STORY_REASSIGN_TARGETS,
    STORY_VIEWER_MEMBER_ID,
  } from "./contextFixtures";

  interface RowStory {
    readonly item: CallLiveItem;
    readonly doIt?: CallDoIt | null;
    readonly answer?: StoryDoItAnswer;
    readonly blocked?: boolean;
    readonly arriving?: boolean;
    readonly width?: number;
  }

  const phone = { viewport: { value: "mobile1", isRotated: false } };

  const settled = () => Promise.resolve();

  const answering = (answer: StoryDoItAnswer) => () =>
    answer === "hang" ? new Promise<DoItStart>(() => undefined) : Promise.resolve(answer);

  const click =
    (name: string) =>
    async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      await userEvent.click(within(canvasElement).getByRole("button", { name }));
    };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Context item row",
    component: ContextItemRow,
  });
</script>

<script lang="ts">
  import { setIsPhoneContext } from "@reintersect/ui";

  setIsPhoneContext();
</script>

{#snippet row({
  item,
  doIt = null,
  answer = "started",
  blocked = false,
  arriving = false,
  width = 360,
}: RowStory)}
  <CallStoryFrame class="p-4">
    <div style:width="{width}px" class="max-w-full px-3">
      <div class="-mx-2">
        <ContextItemRow
          {item}
          {arriving}
          viewerMemberId={STORY_VIEWER_MEMBER_ID}
          reassignTargets={STORY_REASSIGN_TARGETS}
          {doIt}
          doItBlocked={blocked}
          ondismiss={settled}
          onreassign={settled}
          ondoit={answering(answer)}
        />
      </div>
    </div>
  </CallStoryFrame>
{/snippet}

<Story asChild name="Note that reaches them tomorrow"
  >{@render row({ item: STORY_ITEMS.note })}</Story
>

<Story asChild name="Note later in the week">{@render row({ item: STORY_ITEMS.noteLater })}</Story>

<Story asChild name="Note without a time">
  {@render row({ item: { ...STORY_ITEMS.note, reachesAt: null } })}
</Story>

<Story asChild name="Your action, Do it">{@render row({ item: STORY_ITEMS.mine })}</Story>

<Story asChild name="Someone else's action">{@render row({ item: STORY_ITEMS.theirs })}</Story>

<Story asChild name="Action nobody owns">{@render row({ item: STORY_ITEMS.anyone })}</Story>

<Story asChild name="Ask, Do it">{@render row({ item: STORY_ITEMS.ask })}</Story>

<Story asChild name="Ask, starting" play={click("Do it")}>
  {@render row({ item: STORY_ITEMS.ask, answer: "hang" })}
</Story>

<Story asChild name="Ask, couldn't start" play={click("Do it")}>
  {@render row({ item: STORY_ITEMS.ask, answer: "failed" })}
</Story>

<Story asChild name="Ask, no model">
  {@render row({ item: STORY_ITEMS.ask, blocked: true })}
</Story>

<Story asChild name="Ask, running">
  {@render row({ item: STORY_ITEMS.ask, doIt: STORY_ITEM_DO_ITS.running })}
</Story>

<Story asChild name="Ask, done">
  {@render row({ item: STORY_ITEMS.ask, doIt: STORY_ITEM_DO_ITS.done })}
</Story>

<Story asChild name="Ask, failed">
  {@render row({ item: STORY_ITEMS.ask, doIt: STORY_ITEM_DO_ITS.failed })}
</Story>

<Story asChild name="Agreement">{@render row({ item: STORY_ITEMS.agreement })}</Story>

<Story asChild name="Just arrived">{@render row({ item: STORY_ITEMS.mine, arriving: true })}</Story>

<Story asChild name="Change owner" play={click("Change owner")}>
  {@render row({ item: STORY_ITEMS.theirs })}
</Story>

<Story asChild name="Long text wraps at the panel floor">
  {@render row({ item: STORY_ITEMS.long, width: PANEL_FLOOR_PX })}
</Story>

<Story asChild name="Your action on a phone" globals={phone}>
  {@render row({ item: STORY_ITEMS.mine, width: 320 })}
</Story>
