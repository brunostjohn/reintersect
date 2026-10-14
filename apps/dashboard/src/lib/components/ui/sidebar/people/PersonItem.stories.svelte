<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, waitFor } from "storybook/test";
  import PersonItemPlayground, {
    STORY_EMOJI_ONLY_STATUS,
    STORY_IN_CALL_STATUS,
    STORY_STATUS,
  } from "./PersonItemPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Person actions",
    component: PersonItemPlayground,
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const showStatusTooltip = async ({ canvasElement }: PlayContext) => {
    const status = canvasElement.querySelector<HTMLElement>("[data-custom-status]");

    await expect(status).not.toBeNull();
    if (!status) return;

    await fireEvent.pointerEnter(status, { pointerType: "mouse" });
    await fireEvent.pointerMove(status, { pointerType: "mouse" });
    await waitFor(
      () =>
        expect(document.body.querySelector("[data-tooltip-content]")).toHaveTextContent(
          /Back Monday · until/,
        ),
      { timeout: 2000 },
    );
  };
</script>

<Story name="Person without conversation history" />

<Story name="Mobile action drawer" globals={PHONE} />

<Story name="With a status, dark" args={{ status: STORY_STATUS, theme: "dark" }} />

<Story name="With a status, light" args={{ status: STORY_STATUS, theme: "light" }} />

<Story
  name="With a status on a phone"
  args={{ status: STORY_STATUS, theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Status beside a long name and unread messages"
  args={{
    status: STORY_STATUS,
    lastName: "Montgomery-Featherstonehaugh",
    unreadCount: 3,
    theme: "dark",
  }}
/>

<Story
  name="Emoji-only status while idle"
  args={{ status: STORY_EMOJI_ONLY_STATUS, presence: "idle", theme: "light" }}
/>

<Story
  name="In a call while on Do not disturb"
  args={{ status: STORY_IN_CALL_STATUS, presence: "dnd", theme: "dark" }}
/>

<Story
  name="Status tooltip"
  args={{ status: STORY_STATUS, theme: "dark" }}
  play={showStatusTooltip}
/>
