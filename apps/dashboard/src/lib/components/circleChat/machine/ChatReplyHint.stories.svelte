<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import {
    HINT_ARRIVING_ID,
    HINT_LONG_ID,
  } from "$lib/components/circleChat/chat/hintScenarioFixtures";
  import ChatReplyHintPlayground from "./ChatReplyHintPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Machine/Reply hint",
    component: ChatReplyHintPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const showsHook = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const hint = canvasElement.querySelector(`[data-chat-hint="${HINT_ARRIVING_ID}"]`);

    await expect(hint?.querySelector("[data-annotation-hook]")).not.toBeNull();
    await expect(hint?.querySelectorAll("[data-chat-hint-source]")).toHaveLength(3);
    await expect(hint?.querySelector("a")).toHaveAttribute(
      "href",
      "https://app.reintersect.com/circles/launch/conversation/post-digest",
    );
  };

  const fillsMessageWidth = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await showsHook({ canvasElement });

    const hint = canvasElement.querySelector<HTMLElement>(`[data-chat-hint="${HINT_ARRIVING_ID}"]`);
    const message = canvasElement.querySelector<HTMLElement>(
      `[data-chat-body="${HINT_ARRIVING_ID}"]`,
    );

    if (hint === null || message === null) throw new Error("Hint or message is missing");

    const hintBounds = hint.getBoundingClientRect();
    const messageBounds = message.getBoundingClientRect();

    await expect(Math.abs(hintBounds.left - messageBounds.left)).toBeLessThanOrEqual(1);
    await expect(Math.abs(hintBounds.right - messageBounds.right)).toBeLessThanOrEqual(1);
  };

  const staysQuiet = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expect(canvasElement.querySelector("[data-chat-message]")).not.toBeNull();
    await expect(canvasElement.querySelector("[data-chat-hint]")).toBeNull();
    await expect(canvasElement.querySelector("[data-annotation-hook]")).toBeNull();
  };

  const expandAnswer = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const hint = canvasElement.querySelector(`[data-chat-hint="${HINT_LONG_ID}"]`);
    if (hint === null) throw new Error("Long hint is missing");

    const toggle = await within(hint as HTMLElement).findByRole("button", {
      name: m.circle_chat_machine_hint_more(),
    });

    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(hint.querySelector("[data-chat-hint-answer]")).not.toHaveClass("line-clamp-2");
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle);
  };

  const dismissHint = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const hint = canvasElement.querySelector<HTMLElement>(`[data-chat-hint="${HINT_ARRIVING_ID}"]`);
    if (hint === null) throw new Error("Hint is missing");

    const dismiss = within(hint).getByRole("button", { name: m.circles_reply_hint_dismiss() });
    dismiss.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(hint).not.toBeInTheDocument());
    await expect(
      canvasElement.querySelector(`[data-chat-message="${HINT_ARRIVING_ID}"]`),
    ).not.toBeNull();
    await expect(canvasElement.querySelector(`[data-chat-hint="${HINT_LONG_ID}"]`)).not.toBeNull();
  };
</script>

<Story name="Populated, dark" args={{ theme: "dark" }} play={fillsMessageWidth} />

<Story name="Populated, light" args={{ theme: "light" }} play={fillsMessageWidth} />

<Story name="Populated, phone" args={{ theme: "dark" }} globals={PHONE} play={fillsMessageWidth} />

<Story
  name="Populated, light phone"
  args={{ theme: "light" }}
  globals={PHONE}
  play={fillsMessageWidth}
/>

<Story name="Loading, dark" args={{ state: "loading", theme: "dark" }} play={staysQuiet} />

<Story name="Loading, light" args={{ state: "loading", theme: "light" }} play={staysQuiet} />

<Story
  name="Loading, phone"
  args={{ state: "loading", theme: "dark" }}
  globals={PHONE}
  play={staysQuiet}
/>

<Story name="Error, dark" args={{ state: "error", theme: "dark" }} play={staysQuiet} />

<Story name="Error, light" args={{ state: "error", theme: "light" }} play={staysQuiet} />

<Story
  name="Error, phone"
  args={{ state: "error", theme: "dark" }}
  globals={PHONE}
  play={staysQuiet}
/>

<Story name="Empty, dark" args={{ state: "empty", theme: "dark" }} play={staysQuiet} />

<Story name="Empty, light" args={{ state: "empty", theme: "light" }} play={staysQuiet} />

<Story
  name="Empty, phone"
  args={{ state: "empty", theme: "dark" }}
  globals={PHONE}
  play={staysQuiet}
/>

<Story name="Without citations" args={{ theme: "dark", unlinked: true }} />

<Story name="Long answer expanded" args={{ theme: "dark" }} play={expandAnswer} />

<Story
  name="Keyboard dismissal"
  args={{ theme: "dark", memberId: "hint-dismiss-story" }}
  play={dismissHint}
/>
