<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import PrimitiveStoryFrame, { type StoryTheme } from "./PrimitiveStoryFrame.svelte";
  import { SMART_LINES, STATUSES, TYPING_WHY } from "./primitiveStoryFixtures";
  import SmartLine from "./SmartLine.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Primitives/Smart line",
    component: SmartLine,
    parameters: { layout: "fullscreen" },
  });

  const SIZES = ["row", "pane", "card"] as const;
  const LINES = [
    { text: SMART_LINES.waiting, why: TYPING_WHY },
    { text: SMART_LINES.doing, why: STATUSES.doing.why },
    { text: SMART_LINES.long, why: null },
  ];

  const openWhy = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const [line] = within(canvasElement).getAllByRole("button");

    await userEvent.hover(line);
    await within(canvasElement.ownerDocument.body).findByRole(
      "dialog",
      { name: "Where it stands" },
      { timeout: 3000 },
    );
  };
</script>

{#snippet everySize(width: "column" | "narrow", theme: StoryTheme | undefined)}
  <PrimitiveStoryFrame {theme} {width} class="px-4">
    {#each SIZES as size (size)}
      <div class="flex flex-col gap-2">
        <p class="text-xs font-medium text-muted-foreground">{size}</p>
        <div class={size === "card" ? "flex w-64 flex-col gap-2" : "flex flex-col gap-2"}>
          {#each LINES as line (line.text)}
            <SmartLine text={line.text} why={line.why} {size} onjump={() => {}} />
          {/each}
        </div>
      </div>
    {/each}
  </PrimitiveStoryFrame>
{/snippet}

{#snippet pendingEverySize(theme: StoryTheme, reducedMotion: boolean | undefined)}
  <PrimitiveStoryFrame {theme} class="px-4">
    {#each SIZES as size (size)}
      <div class="flex flex-col gap-2">
        <p class="text-xs font-medium text-muted-foreground">{size}</p>
        <div class={size === "card" ? "flex w-64 flex-col gap-2" : "flex flex-col gap-2"}>
          <SmartLine text={null} {size} pending {reducedMotion} />
          <SmartLine text={SMART_LINES.doing} {size} pending {reducedMotion} />
        </div>
      </div>
    {/each}
  </PrimitiveStoryFrame>
{/snippet}

<Story asChild name="Every size">{@render everySize("column", undefined)}</Story>

<Story asChild name="Every size, dark">{@render everySize("column", "dark")}</Story>

<Story asChild name="Every size, light">{@render everySize("column", "light")}</Story>

<Story asChild name="Narrow container, dark">{@render everySize("narrow", "dark")}</Story>

<Story asChild name="Hover shows why" play={openWhy}>
  <PrimitiveStoryFrame class="px-4">
    <SmartLine text={SMART_LINES.waiting} why={TYPING_WHY} onjump={() => {}} />
  </PrimitiveStoryFrame>
</Story>

<Story asChild name="Empty renders nothing, dark">
  <PrimitiveStoryFrame theme="dark" class="px-4">
    <p class="text-xs text-muted-foreground">
      A conversation with no line yet draws nothing below.
    </p>
    <SmartLine text={null} />
    <SmartLine text="   " />
  </PrimitiveStoryFrame>
</Story>

<Story asChild name="Creating description, every size, dark">
  {@render pendingEverySize("dark", undefined)}
</Story>

<Story asChild name="Creating description, every size, light">
  {@render pendingEverySize("light", undefined)}
</Story>

<Story asChild name="Creating description, reduced motion, dark">
  {@render pendingEverySize("dark", true)}
</Story>

<Story asChild name="Creating description, reduced motion, light">
  {@render pendingEverySize("light", true)}
</Story>
