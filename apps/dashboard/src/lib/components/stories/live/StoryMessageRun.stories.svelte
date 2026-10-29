<script module lang="ts">
  import type { MessageRunAttrs } from "@reintersect/tiptap/isomorphic/story/attrs";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import StoryLivePlayground from "./StoryLivePlayground.svelte";
  import StoryMessageRun from "./StoryMessageRun.svelte";
  import { LIVE_RUN_MESSAGE_IDS, LIVE_TEAM } from "./storyLiveFixtures";
  import { LIVE_MEMO_MESSAGE_ID } from "./storyLiveMemoFixtures";
  import {
    LIVE_AGENT_CONVERSATION_ID,
    LIVE_AGENT_MESSAGE_IDS,
    LIVE_BROKEN_IMAGE_MESSAGE_ID,
    LIVE_DM_MEMBER_IDS,
    LIVE_DM_MESSAGE_IDS,
    LIVE_LONG_MESSAGE_ID,
    LIVE_MEDIA_MESSAGE_ID,
    LIVE_MENTION_MESSAGE_ID,
    LIVE_RICH_MESSAGE_ID,
  } from "./storyMessageRunFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Document/Message run",
    component: StoryMessageRun,
    parameters: { layout: "fullscreen" },
  });

  const LIGHT = { darkMode: { current: "light" } };

  const run = (count: number): MessageRunAttrs => ({
    blockId: "block-run",
    source: { kind: "circle", teamId: LIVE_TEAM.id },
    messageIds: Array.take(LIVE_RUN_MESSAGE_IDS, count),
  });

  const messageCount = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll("[data-story-run-message]").length;

  const MEMO_RUN: MessageRunAttrs = {
    blockId: "block-memo-run",
    source: { kind: "circle", teamId: LIVE_TEAM.id },
    messageIds: [LIVE_RUN_MESSAGE_IDS[0] ?? "", LIVE_MEMO_MESSAGE_ID],
  };

  const circleRun = (messageIds: ReadonlyArray<string>): MessageRunAttrs => ({
    blockId: "block-shaped-run",
    source: { kind: "circle", teamId: LIVE_TEAM.id },
    messageIds,
  });

  const DM_RUN: MessageRunAttrs = {
    blockId: "block-dm-run",
    source: { kind: "dm", memberIds: LIVE_DM_MEMBER_IDS },
    messageIds: LIVE_DM_MESSAGE_IDS,
  };

  const AGENT_RUN: MessageRunAttrs = {
    blockId: "block-agent-run",
    source: { kind: "agentChat", conversationId: LIVE_AGENT_CONVERSATION_ID },
    messageIds: LIVE_AGENT_MESSAGE_IDS,
  };

  const MEDIA_CAP_PX = 320;

  interface StyleQuery {
    readonly messageId: string;
    readonly selector: string;
  }

  const styleOf = (canvasElement: HTMLElement, { messageId, selector }: StyleQuery) => {
    const element = canvasElement.querySelector(`[data-chat-body="${messageId}"] ${selector}`);

    return element === null ? undefined : getComputedStyle(element);
  };

  const richStyle = (canvasElement: HTMLElement, selector: string) =>
    styleOf(canvasElement, { messageId: LIVE_RICH_MESSAGE_ID, selector });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const reactionChips = (canvasElement: HTMLElement) => [
    ...canvasElement.querySelectorAll<HTMLButtonElement>("[data-story-run-message] .reaction-chip"),
  ];

  const showsReadOnlyReactions = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(reactionChips(canvasElement).length).toBeGreaterThan(0));
    await expect(canvasElement.querySelector("[data-reaction-add]")).toBeNull();
    for (const chip of reactionChips(canvasElement)) {
      await expect(chip.getAttribute("aria-disabled")).toBe("true");
    }
  };

  const withinMediaCap = (element: Element | null) => {
    const box = element?.getBoundingClientRect();

    return (
      box !== undefined &&
      Math.round(box.height) <= MEDIA_CAP_PX &&
      Math.round(box.width) <= MEDIA_CAP_PX
    );
  };

  const memoTurns = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll("[data-story-run-memo-turn]").length;

  const showsTheChipOnly = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-story-run-memo]")).not.toBeNull(),
    );
    await expect(canvasElement.querySelector("[data-story-run-memo-transcript]")).toBeNull();
    await expect(canvasElement.querySelector("audio, [data-voice-memo-player]")).toBeNull();
  };
</script>

{#snippet inStory(attrs: MessageRunAttrs)}
  <div class="notiptap-subtree whitespace-normal">
    <StoryMessageRun {attrs} />
  </div>
{/snippet}

<Story
  name="One message"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() =>
      expect(canvas.getByText(/Offline mode is ready for TestFlight/u)).toBeVisible(),
    );
    await waitFor(() =>
      expect(
        canvas.getByRole("link", { name: m.stories_document_message_run_open() }),
      ).toBeVisible(),
    );
    await expect(messageCount(canvasElement)).toBe(1);
  }}
>
  <StoryLivePlayground scenario="populated"> {@render inStory(run(1))} </StoryLivePlayground>
</Story>

<Story
  name="Three messages"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByText(/200 is fine on everything/u);
    await expect(messageCount(canvasElement)).toBe(3);
    await expect(canvas.getAllByText("Grace Hopper")).toHaveLength(1);
  }}
>
  <StoryLivePlayground scenario="populated"> {@render inStory(run(3))} </StoryLivePlayground>
</Story>

<Story
  name="Grouped run"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByText(/If that's too big for older phones/u);
    await expect(messageCount(canvasElement)).toBe(2);
    await expect(canvas.getAllByText("Grace Hopper")).toHaveLength(1);
    await expect(canvasElement.querySelectorAll("[data-chat-body]")).toHaveLength(2);
  }}
>
  <StoryLivePlayground scenario="populated"> {@render inStory(run(2))} </StoryLivePlayground>
</Story>

<Story
  name="Three authors"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByText(/Can we get a setting for it/u);
    await expect(messageCount(canvasElement)).toBe(4);
    for (const name of ["Grace Hopper", "Kai Brennan", "Ada Okafor"]) {
      await expect(canvas.getAllByText(name)).toHaveLength(1);
    }
  }}
>
  <StoryLivePlayground scenario="populated"> {@render inStory(run(4))} </StoryLivePlayground>
</Story>

<Story
  name="A long message"
  play={async ({ canvasElement }) => {
    await within(canvasElement).findByText(/the newer edit wins/u);
    await expect(
      canvasElement.querySelectorAll(`[data-chat-body="${LIVE_LONG_MESSAGE_ID}"] p`),
    ).toHaveLength(3);
  }}
>
  <StoryLivePlayground scenario="populated">
    {@render inStory(circleRun([LIVE_RUN_MESSAGE_IDS[0] ?? "", LIVE_LONG_MESSAGE_ID]))}
  </StoryLivePlayground>
</Story>

<Story
  name="A message with a list, code and a quote"
  play={async ({ canvasElement }) => {
    await waitFor(() => expect(richStyle(canvasElement, "pre")).toBeDefined());
    await expect(richStyle(canvasElement, "ul")?.listStyleType).toBe("disc");
    await expect(richStyle(canvasElement, "ol")?.listStyleType).toBe("decimal");
    await expect(richStyle(canvasElement, ":not(pre) > code")?.borderRadius).not.toBe("0px");
    await expect(richStyle(canvasElement, "pre")?.overflowX).toBe("auto");
    await expect(richStyle(canvasElement, "blockquote")?.fontStyle).toBe("italic");
  }}
>
  <StoryLivePlayground scenario="populated">
    {@render inStory(circleRun([LIVE_RICH_MESSAGE_ID]))}
  </StoryLivePlayground>
</Story>

<Story name="A message with a list, code and a quote, light" parameters={LIGHT}>
  <StoryLivePlayground scenario="populated">
    {@render inStory(circleRun([LIVE_RICH_MESSAGE_ID]))}
  </StoryLivePlayground>
</Story>

<Story
  name="A message mentioning you"
  play={async ({ canvasElement }) => {
    const chip = await waitFor(() => {
      const found = canvasElement.querySelector(
        `[data-chat-body="${LIVE_MENTION_MESSAGE_ID}"] .mention-chip`,
      );

      expect(found).not.toBeNull();

      return found as HTMLElement;
    });

    await expect(chip.classList.contains("notiptap")).toBe(true);
    await expect(getComputedStyle(chip).textDecorationLine).toBe("none");
  }}
>
  <StoryLivePlayground scenario="populated">
    {@render inStory(circleRun([LIVE_MENTION_MESSAGE_ID]))}
  </StoryLivePlayground>
</Story>

<Story
  name="Image, video and file"
  play={async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector("[data-album]")).not.toBeNull());
    await expect(canvasElement.querySelector("[data-tray-video]")).not.toBeNull();
    await expect(canvasElement.querySelector("[data-tray-file]")).not.toBeNull();
    await expect(withinMediaCap(canvasElement.querySelector("[data-album]"))).toBe(true);
  }}
>
  <StoryLivePlayground scenario="populated">
    {@render inStory(circleRun([LIVE_MEDIA_MESSAGE_ID]))}
  </StoryLivePlayground>
</Story>

<Story
  name="A failed image"
  play={async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector("[data-album]")).not.toBeNull());
    await expect(withinMediaCap(canvasElement.querySelector("[data-album]"))).toBe(true);
  }}
>
  <StoryLivePlayground scenario="populated">
    {@render inStory(circleRun([LIVE_BROKEN_IMAGE_MESSAGE_ID]))}
  </StoryLivePlayground>
</Story>

<Story
  name="Reactions are read-only"
  play={async (context) => {
    await showsReadOnlyReactions(context);

    const [chip] = reactionChips(context.canvasElement);
    const pressed = chip?.getAttribute("aria-pressed");

    if (chip !== undefined) await userEvent.click(chip);
    await expect(chip?.getAttribute("aria-pressed")).toBe(pressed);
  }}
>
  <StoryLivePlayground scenario="populated"> {@render inStory(run(3))} </StoryLivePlayground>
</Story>

<Story
  name="A direct message run"
  play={async (context) => {
    const canvas = within(context.canvasElement);

    await canvas.findByText(/they'll be up before lunch/u);
    await expect(messageCount(context.canvasElement)).toBe(3);
    await expect(
      canvas.getByRole("link", { name: m.stories_document_message_run_open() }),
    ).toBeVisible();
    await showsReadOnlyReactions(context);
  }}
>
  <StoryLivePlayground scenario="populated"> {@render inStory(DM_RUN)} </StoryLivePlayground>
</Story>

<Story
  name="An agent chat run"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByText(/About 4% of sessions/u);
    await expect(canvas.getByText("Offline mode rollout")).toBeVisible();
    await expect(canvasElement.querySelectorAll('[data-story-run-author="actor"]')).toHaveLength(2);
    await expect(canvasElement.querySelectorAll('[data-story-run-author="agent"]')).toHaveLength(2);
  }}
>
  <StoryLivePlayground scenario="populated"> {@render inStory(AGENT_RUN)} </StoryLivePlayground>
</Story>

<Story name="An agent chat run, light" parameters={LIGHT}>
  <StoryLivePlayground scenario="populated"> {@render inStory(AGENT_RUN)} </StoryLivePlayground>
</Story>

<Story name="Image, video and file, light" parameters={LIGHT}>
  <StoryLivePlayground scenario="populated">
    {@render inStory(circleRun([LIVE_RUN_MESSAGE_IDS[0] ?? "", LIVE_MEDIA_MESSAGE_ID]))}
  </StoryLivePlayground>
</Story>

<Story
  name="Author hovercard"
  play={async ({ canvasElement }) => {
    const name = await waitFor(() => {
      const link = canvasElement.querySelector<HTMLElement>(
        "[data-story-run-message] p [data-member-hover-card]",
      );

      expect(link).not.toBeNull();

      return link as HTMLElement;
    });
    const avatar = canvasElement.querySelector("[data-story-run-message] [data-member-hover-card]");

    await expect(avatar?.getAttribute("aria-hidden")).toBe("true");
    await userEvent.hover(name);
    await waitFor(
      () =>
        expect(
          document.querySelector(
            `[data-member-card="${name.getAttribute("data-member-hover-card")}"]`,
          ),
        ).not.toBeNull(),
      { timeout: 3000 },
    );
  }}
>
  <StoryLivePlayground scenario="populated"> {@render inStory(run(3))} </StoryLivePlayground>
</Story>

<Story
  name="Five messages"
  play={async ({ canvasElement }) => {
    await within(canvasElement).findByText(/it'll live under Storage/u);
    await expect(messageCount(canvasElement)).toBe(5);
  }}
>
  <StoryLivePlayground scenario="populated"> {@render inStory(run(5))} </StoryLivePlayground>
</Story>

<Story
  name="A deleted message"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() =>
      expect(canvas.getByText(/200 is fine on everything/u)).toBeVisible(),
    );
    await expect(messageCount(canvasElement)).toBe(2);
    await expect(canvas.queryByText(/If that's too big for older phones/u)).toBeNull();
  }}
>
  <StoryLivePlayground scenario="populated" deletedMessageIds={[LIVE_RUN_MESSAGE_IDS[1] ?? ""]}>
    {@render inStory(run(3))}
  </StoryLivePlayground>
</Story>

<Story
  name="Loading"
  play={async ({ canvasElement }) => {
    const frame = canvasElement.querySelector("[data-story-message-run-frame]");

    await expect(frame?.getAttribute("aria-busy")).toBe("true");
    await expect(messageCount(canvasElement)).toBe(0);
  }}
>
  <StoryLivePlayground scenario="loading"> {@render inStory(run(3))} </StoryLivePlayground>
</Story>

<Story
  name="Error"
  play={async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        within(canvasElement).getByText(m.stories_document_message_run_failed()),
      ).toBeVisible(),
    );
  }}
>
  <StoryLivePlayground scenario="error"> {@render inStory(run(3))} </StoryLivePlayground>
</Story>

<Story
  name="Every message deleted"
  play={async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-story-message-run-frame]")).toBeNull(),
    );
    await expect(messageCount(canvasElement)).toBe(0);
    await expect(canvasElement.querySelector("[data-story-message-run-gone]")).not.toBeNull();
  }}
>
  <StoryLivePlayground scenario="populated" deletedMessageIds={LIVE_RUN_MESSAGE_IDS}>
    {@render inStory(run(2))}
  </StoryLivePlayground>
</Story>

<Story
  name="A voice memo"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByText(/Quick one on Acme before the renewal call/u);
    await expect(memoTurns(canvasElement)).toBe(5);
    await expect(canvas.getAllByText("Sam Lee").length).toBeGreaterThan(0);
    await expect(canvas.getByText("Voice 3")).toBeVisible();
    await expect(canvasElement.querySelector("audio, [data-voice-memo-player]")).toBeNull();
  }}
>
  <StoryLivePlayground scenario="populated" memo="ready">
    {@render inStory(MEMO_RUN)}
  </StoryLivePlayground>
</Story>

<Story
  name="A voice memo with a guessed speaker"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(
      (await canvas.findAllByText(m.voice_memos_voice_probably({ name: "Sam Lee" }))).length,
    ).toBeGreaterThan(0);
  }}
>
  <StoryLivePlayground scenario="populated" memo="probable">
    {@render inStory(MEMO_RUN)}
  </StoryLivePlayground>
</Story>

<Story name="A voice memo still transcribing" play={showsTheChipOnly}>
  <StoryLivePlayground scenario="populated" memo="pending">
    {@render inStory(MEMO_RUN)}
  </StoryLivePlayground>
</Story>

<Story
  name="A voice memo in a run that's loading"
  play={async ({ canvasElement }) => {
    const frame = canvasElement.querySelector("[data-story-message-run-frame]");

    await expect(frame?.getAttribute("aria-busy")).toBe("true");
    await expect(canvasElement.querySelector("[data-story-run-memo]")).toBeNull();
  }}
>
  <StoryLivePlayground scenario="loading" memo="ready">
    {@render inStory(MEMO_RUN)}
  </StoryLivePlayground>
</Story>

<Story
  name="A voice memo in a run that fails"
  play={async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        within(canvasElement).getByText(m.stories_document_message_run_failed()),
      ).toBeVisible(),
    );
    await expect(canvasElement.querySelector("[data-story-run-memo]")).toBeNull();
  }}
>
  <StoryLivePlayground scenario="error" memo="ready">
    {@render inStory(MEMO_RUN)}
  </StoryLivePlayground>
</Story>

<Story name="A voice memo that isn't readable" play={showsTheChipOnly}>
  <StoryLivePlayground scenario="populated" memo="missing">
    {@render inStory(MEMO_RUN)}
  </StoryLivePlayground>
</Story>

<Story name="A voice memo, light" parameters={LIGHT}>
  <StoryLivePlayground scenario="populated" memo="ready">
    {@render inStory(MEMO_RUN)}
  </StoryLivePlayground>
</Story>

<Story name="Five messages, light" parameters={LIGHT}>
  <StoryLivePlayground scenario="populated"> {@render inStory(run(5))} </StoryLivePlayground>
</Story>
