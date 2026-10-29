<script module lang="ts">
  import type { StoryReactionSource } from "./storyReactions";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, within } from "storybook/test";
  import StoryReactionsRow from "./StoryReactionsRow.svelte";
  import StoryScreenPlayground from "./StoryScreenPlayground.svelte";
  import {
    SCREEN_ORPHANED_KEY,
    SCREEN_ORPHANED_REACTIONS,
    SCREEN_REACTIONS,
  } from "./storyScreenFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Story reactions row",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const LIGHT = { darkMode: { current: "light" } };

  const onreact = fn();

  const onunreact = fn();

  const ORPHANED = new Set([SCREEN_ORPHANED_KEY]);

  const showsAdd = async ({ canvasElement }: PlayContext) => {
    await expect(
      await within(canvasElement).findByRole("button", { name: m.common_actions_add_a_reaction() }),
    ).toBeVisible();
  };
</script>

{#snippet row(reactions: ReadonlyArray<StoryReactionSource>, orphaned: ReadonlySet<string> = new Set())}
  <StoryScreenPlayground>
    <div class="p-8">
      <StoryReactionsRow {reactions} orphanedAnchorKeys={orphaned} {onreact} {onunreact} />
    </div>
  </StoryScreenPlayground>
{/snippet}

<Story asChild name="Empty" play={showsAdd}> {@render row([])} </Story>

<Story asChild name="Populated" play={showsAdd}> {@render row(SCREEN_REACTIONS)} </Story>

<Story asChild name="With orphaned passages">
  {@render row(SCREEN_ORPHANED_REACTIONS, ORPHANED)}
</Story>

<Story asChild name="Passage reactions stay on their passage">
  {@render row(SCREEN_ORPHANED_REACTIONS)}
</Story>

<Story asChild name="Light" parameters={LIGHT} play={showsAdd}>
  {@render row(SCREEN_REACTIONS)}
</Story>
