<script module lang="ts">
  import type { TeamKind } from "@reintersect/effect/schema";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import TeamSelector from "./TeamSelector.svelte";

  interface StoryCircle {
    readonly team: {
      readonly id: string;
      readonly name: string;
      readonly slug: string;
      readonly emoji: string;
      readonly kind: TeamKind;
    };
  }

  interface PickerStory {
    readonly circles: ReadonlyArray<StoryCircle>;
    readonly chatFlag: boolean;
    readonly selectedCircleId?: string;
    readonly compact?: boolean;
  }

  const { Story } = defineMeta({
    title: "Dashboard/Composer/Circle picker",
    component: TeamSelector,
  });

  const findTrigger = (canvasElement: HTMLElement) =>
    within(canvasElement).findByRole("button", { name: m.composer_circle_select_label() });

  const openPicker = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(await findTrigger(canvasElement));
  };

  const searchHundreds = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await openPicker({ canvasElement });

    const body = within(document.body);

    await expect(await body.findAllByRole("option")).toHaveLength(50);
    await userEvent.type(body.getByPlaceholderText(m.composer_circle_picker_search()), "212");
    await expect(await body.findAllByRole("option")).toHaveLength(1);
  };

  const focusFromKeyboard = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const trigger = await findTrigger(canvasElement);

    await userEvent.tab();
    await expect(trigger).toHaveFocus();
  };
</script>

<script lang="ts">
  import { composerCircleChoices } from "./composerCircles";

  const GENERAL: StoryCircle = {
    team: { id: "general", name: "General", slug: "general", emoji: "💬", kind: "chat" },
  };
  const PRODUCT: StoryCircle = {
    team: { id: "product", name: "Product", slug: "product", emoji: "📦", kind: "posts" },
  };
  const LAUNCH: StoryCircle = {
    team: { id: "launch", name: "Launch", slug: "launch", emoji: "🚀", kind: "posts" },
  };
  const DESIGN: StoryCircle = {
    team: { id: "design", name: "Design", slug: "design", emoji: "🎨", kind: "chat" },
  };
  const MIXED = [GENERAL, PRODUCT, LAUNCH, DESIGN];
  const HUNDREDS: ReadonlyArray<StoryCircle> = Array.from({ length: 300 }, (_, index) => ({
    team: {
      id: `circle-${index + 1}`,
      name: `Project ${index + 1}`,
      slug: `project-${index + 1}`,
      emoji: "🧭",
      kind: "posts",
    },
  }));
  const ALL_CHAT = [GENERAL, DESIGN];
</script>

{#snippet picker({ circles, chatFlag, selectedCircleId, compact = false }: PickerStory)}
  {@const choices = composerCircleChoices({ circles, connected: [], chatFlag })}
  <div class="w-[min(calc(100vw-2rem),48rem)] rounded-xl border bg-background p-3">
    <TeamSelector
      circles={choices.circles as never}
      selectedCircleId={selectedCircleId ?? null}
      chatCirclesHidden={choices.chatCircleIds.length > 0}
      {compact}
      onSelect={() => {}}
    />
  </div>
{/snippet}

<Story asChild name="Circle chat off, every circle" play={openPicker}>
  {@render picker({ circles: MIXED, chatFlag: false, selectedCircleId: "product" })}
</Story>

<Story asChild name="Circle chat on, conversations-only circles" play={openPicker}>
  {@render picker({ circles: MIXED, chatFlag: true, selectedCircleId: "launch" })}
</Story>

<Story asChild name="Circle chat on, draft from a chat circle" play={openPicker}>
  {@render picker({ circles: MIXED, chatFlag: true, selectedCircleId: "general" })}
</Story>

<Story asChild name="Hundreds of circles, searchable" play={searchHundreds}>
  {@render picker({ circles: HUNDREDS, chatFlag: false })}
</Story>

<Story asChild name="Hundreds of circles, phone" play={openPicker}>
  {@render picker({ circles: HUNDREDS, chatFlag: false, compact: true })}
</Story>

<Story asChild name="Empty, every circle is a chat" play={openPicker}>
  {@render picker({ circles: ALL_CHAT, chatFlag: true })}
</Story>

<Story asChild name="Empty, closed">
  {@render picker({ circles: ALL_CHAT, chatFlag: true })}
</Story>

<Story asChild name="Empty, phone" play={openPicker}>
  {@render picker({ circles: ALL_CHAT, chatFlag: true, compact: true })}
</Story>

<Story asChild name="No circles yet" play={openPicker}>
  {@render picker({ circles: [], chatFlag: false })}
</Story>

<Story asChild name="Keyboard focus" play={focusFromKeyboard}>
  {@render picker({ circles: MIXED, chatFlag: true, selectedCircleId: "product" })}
</Story>
