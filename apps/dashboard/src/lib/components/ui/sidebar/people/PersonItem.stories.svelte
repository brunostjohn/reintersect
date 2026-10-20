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

  const checkStatusOverflow = async ({ canvasElement }: PlayContext) => {
    const status = canvasElement.querySelector<HTMLElement>("[data-custom-status]");

    await expect(status).not.toBeNull();
    if (!status) return;

    await expect(getComputedStyle(status).overflow).toBe("visible");
    await expect(getComputedStyle(status.previousElementSibling!).maskImage).toContain(
      "linear-gradient",
    );
  };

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

<Story
  name="With a status, dark"
  args={{ status: STORY_STATUS, theme: "dark" }}
  play={checkStatusOverflow}
/>

<Story
  name="With a status, light"
  args={{ status: STORY_STATUS, theme: "light" }}
  play={checkStatusOverflow}
/>

<Story
  name="With a status on a phone"
  args={{ status: STORY_STATUS, theme: "dark" }}
  globals={PHONE}
  play={checkStatusOverflow}
/>

<Story
  name="Status beside a long name and unread messages"
  args={{
    status: STORY_STATUS,
    lastName: "Montgomery-Featherstonehaugh",
    unreadCount: 3,
    theme: "dark",
  }}
  play={checkStatusOverflow}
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

<Story
  name="Mobile long name with muted unread count"
  args={{ lastName: "Montgomery-Featherstonehaugh", unreadCount: 999, muted: true }}
  globals={PHONE}
  play={async ({ canvasElement }) => {
    const label = canvasElement.querySelector<HTMLElement>(".sidebar-name-title");
    const badge = canvasElement.querySelector<HTMLElement>("[data-sidebar=menu-badge]:not([data-local-time])");
    const action = canvasElement.querySelector<HTMLElement>("[data-sidebar=menu-action]");

    await expect(label).not.toBeNull();
    await expect(badge).not.toBeNull();
    await expect(action).not.toBeNull();
    if (!label) return;
    if (!badge) return;
    if (!action) return;

    await expect(badge.getBoundingClientRect().left).toBeGreaterThanOrEqual(label.getBoundingClientRect().right);
    await expect(action.getBoundingClientRect().left).toBeGreaterThanOrEqual(badge.getBoundingClientRect().right);
  }}
/>
