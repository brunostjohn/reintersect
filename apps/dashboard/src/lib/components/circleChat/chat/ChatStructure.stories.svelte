<script module lang="ts">
  import type { ChatStructure } from "./chatStructure";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor } from "storybook/test";
  import ChatPlaygroundScene from "$lib/story/chatPlayground/ChatPlaygroundScene.svelte";
  import ChatArrivalPlayground from "./ChatArrivalPlayground.svelte";
  import ChatStructurePlayground from "./ChatStructurePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Structure alternatives",
    component: ChatStructurePlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const only = (structure: ChatStructure) => ({ structures: [structure] });

  const overlaps = (first: Element, second: Element) => {
    const a = first.getBoundingClientRect();
    const b = second.getBoundingClientRect();

    return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  };

  const HOVERED = ["tangle-kai-looking", "tangle-kai-toggle", "tangle-ada-fine"];

  const focusAndClear = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const chip = canvasElement.querySelector<HTMLElement>('[data-switch-tag="typing"]');
    if (chip === null) return;

    await userEvent.click(chip);
    await waitFor(() => expect(chip.getAttribute("aria-pressed")).toBe("true"));

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(chip.getAttribute("aria-pressed")).toBe("false"));
  };

  const clickDimmedToClear = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const chip = canvasElement.querySelector<HTMLElement>('[data-switch-tag="typing"]');
    if (chip === null) return;

    await userEvent.click(chip);
    await waitFor(() => expect(chip.getAttribute("aria-pressed")).toBe("true"));

    const dimmedChip = canvasElement.querySelector<HTMLElement>(
      '[data-chat-emphasis="focusDimmed"] [data-switch-tag]',
    );
    if (dimmedChip === null) throw new Error("No dimmed message with a topic chip");

    const dimmedRow = dimmedChip.closest<HTMLElement>("[data-chat-row]");
    if (dimmedRow === null) throw new Error("No row wrapper for dimmed message");
    await expect(dimmedChip.closest("[inert]")).not.toBeNull();

    await userEvent.click(dimmedRow);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-chat-emphasis="focusDimmed"]')).toBeNull(),
    );
    expect(canvasElement.querySelector('[data-switch-tag][aria-pressed="true"]')).toBeNull();
  };

  const hoverTaggedRow = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const tags = () => [...canvasElement.querySelectorAll("[data-chat-tag]")];

    for (const key of HOVERED) {
      const row = canvasElement.querySelector<HTMLElement>(`[data-chat-message="${key}"]`);
      if (row === null) continue;

      await userEvent.hover(row);
      await waitFor(() => {
        const bar = row.querySelector("[data-chat-actions]");

        expect(bar).not.toBeNull();
        if (bar === null) return;

        expect(getComputedStyle(bar).opacity).toBe("1");
        expect(tags().some((tag) => overlaps(bar, tag))).toBe(false);
      });
    }
  };
</script>

<Story name="Side by side, dark" args={{ theme: "dark" }} />

<Story name="Side by side, light" args={{ theme: "light" }} />

<Story name="Side by side, phone" args={{ theme: "dark" }} globals={PHONE} />

<Story name="Labels, dark" args={{ theme: "dark", ...only("labels") }} />

<Story name="Not engaged yet, no status, dark" args={{ theme: "dark", scenario: "notEngaged" }} />

<Story name="Not engaged yet, no status, light" args={{ theme: "light", scenario: "notEngaged" }} />

<Story name="Quiet, dark" args={{ theme: "dark", ...only("quiet") }} />

<Story name="Quiet, light" args={{ theme: "light", ...only("quiet") }} />

<Story name="Inline topic, dark" args={{ theme: "dark", ...only("inline") }} />

<Story name="Inline topic, light" args={{ theme: "light", ...only("inline") }} />

<Story name="Inline topic, phone" args={{ theme: "dark", ...only("inline") }} globals={PHONE} />

<Story
  name="Inline topic without status, dark"
  args={{ theme: "dark", ...only("inline"), chipStatus: false }}
/>

<Story
  name="Inline topic, focused on one conversation, dark"
  args={{ theme: "dark", ...only("inline"), initialFocus: "typing" }}
/>

<Story
  name="Inline topic, focused on one conversation, light"
  args={{ theme: "light", ...only("inline"), initialFocus: "pricing" }}
/>

<Story
  name="Inline topic, select a chip to focus and Esc to clear"
  args={{ theme: "dark", ...only("inline") }}
  play={focusAndClear}
/>

<Story
  name="Inline topic, click a dimmed message to clear focus"
  args={{ theme: "dark", ...only("inline") }}
  play={clickDimmedToClear}
/>

<Story name="Rail, dark" args={{ theme: "dark", ...only("rail") }} />

<Story name="Rail, light" args={{ theme: "light", ...only("rail") }} />

<Story
  name="Rail, focused on one conversation, dark"
  args={{ theme: "dark", ...only("rail"), initialFocus: "typing" }}
/>

<Story name="Rail, phone" args={{ theme: "dark", ...only("rail") }} globals={PHONE} />

<Story
  name="Hover bar clears the tag, labels"
  args={{ theme: "dark", ...only("labels") }}
  play={hoverTaggedRow}
/>

<Story
  name="Hover bar clears the tag, quiet"
  args={{ theme: "dark", ...only("quiet") }}
  play={hoverTaggedRow}
/>

<Story
  name="Hover bar clears the tag, inline topic"
  args={{ theme: "dark", ...only("inline") }}
  play={hoverTaggedRow}
/>

<Story
  name="Hover bar clears the tag, rail"
  args={{ theme: "dark", ...only("rail") }}
  play={hoverTaggedRow}
/>

<Story asChild name="Placement arrives, labels, dark">
  <ChatArrivalPlayground theme="dark" structure="labels" />
</Story>

<Story asChild name="Placement arrives, labels, light">
  <ChatArrivalPlayground theme="light" structure="labels" />
</Story>

<Story asChild name="Placement arrives, quiet, dark">
  <ChatArrivalPlayground theme="dark" structure="quiet" />
</Story>

<Story asChild name="Placement arrives, inline topic, dark">
  <ChatArrivalPlayground theme="dark" structure="inline" />
</Story>

<Story asChild name="Placement arrives, inline topic, light">
  <ChatArrivalPlayground theme="light" structure="inline" />
</Story>

<Story asChild name="Placement arrives, rail, dark">
  <ChatArrivalPlayground theme="dark" structure="rail" />
</Story>

<Story asChild name="Live playground, switch in the panel, dark">
  <ChatPlaygroundScene theme="dark" atMs={60_000} structure="inline" />
</Story>

<Story asChild name="Live playground, switch in the panel, light">
  <ChatPlaygroundScene theme="light" atMs={60_000} structure="rail" />
</Story>
