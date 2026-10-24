<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import {
    HINT_LONG_ID,
    HINT_LONG_SOURCE_ID,
    HINT_SHORT_SOURCE_ID,
  } from "$lib/components/circleChat/chat/hintScenarioFixtures";
  import ChatReplyHintPlayground from "./ChatReplyHintPlayground.svelte";
  import { STORY_PERSON } from "./machineStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Machine/Reply hint message source",
    component: ChatReplyHintPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const LINE_HEIGHT = 20;

  const hintOf = (canvasElement: HTMLElement) => {
    const hint = canvasElement.querySelector<HTMLElement>(`[data-chat-hint="${HINT_LONG_ID}"]`);
    if (hint === null) throw new Error("The hint with message sources is missing");

    return hint;
  };

  const sourceOf = (hint: HTMLElement, hash: string) => {
    const source = hint.querySelector<HTMLElement>(`a[href$="${hash}"]`);
    if (source === null) throw new Error(`The source for ${hash} is missing`);

    return source;
  };

  const staysOneLine = async (hint: HTMLElement) => {
    for (const line of hint.querySelectorAll<HTMLElement>("[data-chat-hint-message]")) {
      await expect(line.getBoundingClientRect().height).toBe(LINE_HEIGHT);
    }
  };

  const showsAuthorAndSnippet = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const hint = hintOf(canvasElement);

    await expect(hint.querySelectorAll('[data-chat-hint-message="resolved"]')).toHaveLength(2);
    await expect(
      within(hint).getByRole("link", {
        name: new RegExp(
          m.circle_chat_machine_hint_source_message_from({ name: STORY_PERSON.ada.name }),
        ),
      }),
    ).toBeVisible();

    const long = sourceOf(hint, `#chat-${HINT_LONG_SOURCE_ID}`).querySelector<HTMLElement>(
      "[data-chat-hint-snippet]",
    );
    const short = sourceOf(hint, `#reply-${HINT_SHORT_SOURCE_ID}`).querySelector<HTMLElement>(
      "[data-chat-hint-snippet]",
    );

    if (long === null || short === null) throw new Error("A message snippet is missing");

    await expect(long.scrollWidth).toBeGreaterThan(long.clientWidth);
    await expect(short.scrollWidth).toBeLessThanOrEqual(short.clientWidth);
    await staysOneLine(hint);
  };

  const showsUnavailable = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const hint = hintOf(canvasElement);
    const fallbacks = hint.querySelectorAll('[data-chat-hint-message="fallback"]');

    await expect(fallbacks).toHaveLength(2);
    await expect(hint.querySelector('[data-chat-hint-message="resolved"]')).toBeNull();

    for (const fallback of fallbacks) {
      await expect(fallback).toHaveTextContent(m.circle_chat_machine_hint_source_message());
    }

    await staysOneLine(hint);
  };
</script>

<Story name="Long and short messages, dark" args={{ theme: "dark" }} play={showsAuthorAndSnippet} />

<Story
  name="Long and short messages, light"
  args={{ theme: "light" }}
  play={showsAuthorAndSnippet}
/>

<Story
  name="Long and short messages, phone"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={showsAuthorAndSnippet}
/>

<Story
  name="Unavailable message, dark"
  args={{ messages: "unreadable", theme: "dark" }}
  play={showsUnavailable}
/>

<Story
  name="Unavailable message, light"
  args={{ messages: "unreadable", theme: "light" }}
  play={showsUnavailable}
/>

<Story
  name="Unavailable message, phone"
  args={{ messages: "unreadable", theme: "dark" }}
  globals={PHONE}
  play={showsUnavailable}
/>
