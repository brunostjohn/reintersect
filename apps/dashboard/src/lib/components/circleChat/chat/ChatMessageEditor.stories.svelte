<script module lang="ts">
  import type { Editor, JSONContent } from "@tiptap/core";
  import { m } from "@reintersect/copy/messages";
  import { makeCallQuoteNode, makePollNode } from "@reintersect/tiptap/isomorphic";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ChatMessageEditorPlayground from "./ChatMessageEditorPlayground.svelte";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const POLL_ID = "poll-story-ship";

  const paragraph = (text: string): JSONContent => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  });

  const cell = (type: "tableHeader" | "tableCell", text: string): JSONContent => ({
    type,
    attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
    content: [paragraph(text)],
  });

  const message = (...blocks: readonly JSONContent[]): JSONContent => ({
    type: "doc",
    content: [...blocks],
  });

  const QUOTE = makeCallQuoteNode({
    source: {
      kind: "call",
      id: "call-story-pair",
      postId: null,
      fromSeq: 4,
      toSeq: 6,
      startMs: 872_000,
      spokenAt: Date.UTC(2026, 8, 27, 14, 14, 32),
    },
    turns: [
      { name: "Grace Hopper", text: "So we agree: no launch before the audit." },
      { name: "Alan Turing", text: "Agreed. I'll book the auditors today." },
    ],
  });

  const TABLE: JSONContent = {
    type: "table",
    content: [
      { type: "tableRow", content: [cell("tableHeader", "Step"), cell("tableHeader", "Owner")] },
      { type: "tableRow", content: [cell("tableCell", "Audit"), cell("tableCell", "Alan")] },
    ],
  };

  const POLL = makePollNode({
    id: POLL_ID,
    question: "When do we ship?",
    options: [
      { id: "option-story-thursday", label: "Thursday" },
      { id: "option-story-friday", label: "Friday" },
    ],
    allowMultiple: false,
    closesAt: null,
    published: true,
  });

  const PLAIN = message(paragraph("Thursday works for me."));

  const WITH_QUOTE = message(QUOTE, paragraph("Putting this on the record."));

  const WITH_TABLE = message(
    paragraph("Here is the plan."),
    TABLE,
    paragraph("Shout if it slips."),
  );

  const WITH_POLL = message(paragraph("Pick a day."), POLL, paragraph("Closing this tomorrow."));

  const UNHELD = message(
    paragraph("This one came from somewhere else."),
    { type: "hologram", attrs: { id: "hologram-story" } },
    paragraph("And it has more to say."),
  );

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Message editor",
    component: ChatMessageEditorPlayground,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const SETTLE = { timeout: 10_000 };

  const MENTION_MENU = '[data-testid="mention-suggestion-list"]';

  const REINTERSECT = '[data-mention-type="reintersect"]';

  const offered = (selector: string) =>
    document.querySelector<HTMLElement>(`${MENTION_MENU} ${selector}`);

  const typeAtEnd = async ({ canvasElement }: PlayContext, text: string) => {
    const editor = await waitFor(() => {
      const mounted = canvasElement.querySelector<HTMLElement & { editor?: Editor }>(
        '[contenteditable="true"]',
      )?.editor;

      if (!mounted) throw new Error("The message editor did not mount");

      return mounted;
    }, SETTLE);

    editor.commands.focus("end");
    await userEvent.keyboard(text);
  };

  const pinsReintersect = async (context: PlayContext) => {
    await typeAtEnd(context, " @rein");
    await waitFor(async () => {
      const first = offered("[data-mention-type]");

      await expect(first).toHaveAttribute("data-mention-type", "reintersect");
      await expect(first).toHaveTextContent(m.mentions_reintersect_subtitle());
    }, SETTLE);
  };

  const convertsTypedMention = async (context: PlayContext) => {
    await typeAtEnd(context, " @reintersect ");
    await waitFor(async () => {
      await expect(
        context.canvasElement.querySelector(`[contenteditable="true"] ${REINTERSECT}`),
      ).toBeVisible();
    }, SETTLE);
  };

  const formatsSelection = async ({ canvasElement }: PlayContext) => {
    const editor = await waitFor(() => {
      const mounted = canvasElement.querySelector<HTMLElement & { editor?: Editor }>(
        '[contenteditable="true"]',
      )?.editor;

      if (!mounted) throw new Error("The message editor did not mount");

      return mounted;
    }, SETTLE);

    editor.chain().focus().setTextSelection({ from: 1, to: 9 }).run();

    const toolbar = await within(canvasElement).findByRole("toolbar", {
      name: m.editor_bubble_toolbar_label(),
    });

    await userEvent.click(within(toolbar).getByRole("button", { name: m.editor_bubble_bold() }));
    await waitFor(() => expect(editor.isActive("bold")).toBe(true), SETTLE);
  };

  const offersNoReintersect = async (context: PlayContext) => {
    await waitFor(async () => {
      await expect(
        context.canvasElement.querySelector("[data-reintersect-mention]"),
      ).toHaveAttribute("data-reintersect-mention", "unavailable");
    }, SETTLE);
    await typeAtEnd(context, " @rein");
    await waitFor(async () => {
      await expect(offered('[data-mention-id="team-reinvention"]')).toBeVisible();
    }, SETTLE);
    await expect(offered(REINTERSECT)).toBeNull();
  };
</script>

<Story name="Plain message" args={{ content: PLAIN, theme: "dark" }} />

<Story name="Plain message, light" args={{ content: PLAIN, theme: "light" }} />

<Story
  name="Format selected text"
  args={{ content: PLAIN, theme: "dark" }}
  play={formatsSelection}
/>

<Story
  name="Format selected text, light"
  args={{ content: PLAIN, theme: "light" }}
  play={formatsSelection}
/>

<Story name="Holds a call quote" args={{ content: WITH_QUOTE, theme: "dark" }} />

<Story name="Holds a table" args={{ content: WITH_TABLE, theme: "dark" }} />

<Story name="Holds a poll nobody voted in" args={{ content: WITH_POLL, theme: "dark" }} />

<Story
  name="Holds a voted poll, removing it asks first"
  args={{ content: WITH_POLL, votedPollId: POLL_ID, theme: "dark" }}
/>

<Story name="Content it cannot hold" args={{ content: UNHELD, theme: "dark" }} />

<Story name="Content it cannot hold, light" args={{ content: UNHELD, theme: "light" }} />

<Story name="Phone" args={{ content: WITH_QUOTE, theme: "dark" }} globals={PHONE} />

<Story
  name="Phone, content it cannot hold"
  args={{ content: UNHELD, theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Editing, Reintersect offered"
  args={{ content: PLAIN, theme: "dark" }}
  play={pinsReintersect}
/>

<Story
  name="Editing, Reintersect offered, light"
  args={{ content: PLAIN, theme: "light" }}
  play={pinsReintersect}
/>

<Story
  name="Editing, typing reintersect and a space makes the mention"
  args={{ content: PLAIN, theme: "dark" }}
  play={convertsTypedMention}
/>

<Story
  name="Editing in a circle connected to Slack, Reintersect not offered"
  args={{ content: PLAIN, connection: "slack", theme: "dark" }}
  play={offersNoReintersect}
/>
