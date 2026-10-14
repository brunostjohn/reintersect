<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import CircleChatViewSlotPlayground from "./CircleChatViewSlotPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Chat view",
    component: CircleChatViewSlotPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const CHAT_BODY = "[data-chat-body]";
  const COMPOSER_QUOTE = "[data-circle-chat-composer-overlay] blockquote[data-quote]";
  const COMPOSER_EDITOR = '[data-circle-chat-composer-overlay] [contenteditable="true"]';

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const firstLongText = (body: Element) =>
    document
      .createTreeWalker(body, NodeFilter.SHOW_TEXT, {
        acceptNode: (node) =>
          (node.textContent?.trim().length ?? 0) >= 12
            ? NodeFilter.FILTER_ACCEPT
            : NodeFilter.FILTER_SKIP,
      })
      .nextNode();

  const streamCoversComposerCorners = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => {
      const scroller = canvasElement.querySelector('[data-testid="circle-chat-scroll"]');
      const composer = canvasElement.querySelector("[data-chat-composer]");
      const body = canvasElement.querySelector(CHAT_BODY);
      if (scroller === null || composer === null || body === null)
        throw new Error("Chat is not ready");

      expect(scroller.getBoundingClientRect().bottom).toBeCloseTo(
        composer.getBoundingClientRect().top +
          Number.parseFloat(getComputedStyle(composer).paddingTop) +
          32,
        0,
      );
      expect(getComputedStyle(body).fontSize).toBe("16px");
    });
  };

  const composerFocused = () => document.activeElement?.closest(COMPOSER_EDITOR) ?? null;

  const selectLatestMessage = async (canvasElement: HTMLElement) => {
    await waitFor(() => expect(canvasElement.querySelector(CHAT_BODY)).not.toBeNull(), {
      timeout: 8000,
    });
    await waitFor(() => expect(composerFocused()).not.toBeNull(), { timeout: 8000 });
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();

    const body = [...canvasElement.querySelectorAll(CHAT_BODY)].at(-1);
    const text = body && firstLongText(body);
    if (!(text instanceof Text)) throw new Error("The latest chat message has no text to select");

    const start = text.data.length - text.data.trimStart().length;
    const end = text.data.trimEnd().length;
    const range = document.createRange();
    range.setStart(text, start);
    range.setEnd(text, end);
    document.getSelection()?.removeAllRanges();
    document.getSelection()?.addRange(range);

    return { text, firstWord: text.data.slice(start, end).split(" ")[0] ?? "" };
  };

  const expectAttributedQuote = (canvasElement: HTMLElement, firstWord: string) =>
    waitFor(
      () => {
        const quote = canvasElement.querySelector(COMPOSER_QUOTE);

        expect(quote?.textContent).toContain(firstWord);
        expect(quote?.querySelector(".rei-quote-author")?.textContent?.trim()).toBeTruthy();
      },
      { timeout: 5000 },
    );

  const replyQuotesSelection = async ({ canvasElement }: PlayContext) => {
    const { firstWord } = await selectLatestMessage(canvasElement);

    const reply = await within(document.body).findByRole(
      "button",
      { name: m.text_reactions_toolbar_reply_label() },
      { timeout: 5000 },
    );
    await userEvent.click(reply);

    await expectAttributedQuote(canvasElement, firstWord);
    expect(canvasElement.querySelector("[data-reply-target]")).not.toBeNull();
  };

  const pastedQuoteStaysAttributed = async ({ canvasElement }: PlayContext) => {
    const { text, firstWord } = await selectLatestMessage(canvasElement);

    const copied = new DataTransfer();
    text.parentElement?.dispatchEvent(
      new ClipboardEvent("copy", { clipboardData: copied, bubbles: true, cancelable: true }),
    );
    document.getSelection()?.removeAllRanges();

    const editor = canvasElement.querySelector(COMPOSER_EDITOR);
    if (!(editor instanceof HTMLElement)) throw new Error("The chat composer is not mounted");

    const pasted = new DataTransfer();
    pasted.setData("text/html", copied.getData("text/html"));
    pasted.setData("text/plain", copied.getData("text/plain"));
    editor.focus();
    editor.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: pasted, bubbles: true, cancelable: true }),
    );

    await expectAttributedQuote(canvasElement, firstWord);
  };
</script>

<Story name="Populated, dark" args={{ theme: "dark" }} play={streamCoversComposerCorners} />

<Story name="Populated, light" args={{ theme: "light" }} />

<Story name="Opens at the unread divider" args={{ theme: "dark", readThrough: "m53" }} />

<Story name="Loading" args={{ theme: "dark", state: "loading" }} />

<Story name="Error" args={{ theme: "dark", state: "error" }} />

<Story name="Empty circle" args={{ theme: "dark", state: "empty" }} />

<Story name="Phone" args={{ theme: "dark" }} globals={PHONE} play={streamCoversComposerCorners} />

<Story
  name="Select text and reply quotes it into the composer"
  args={{ theme: "dark" }}
  play={replyQuotesSelection}
/>

<Story
  name="Pasted quote stays attributed"
  args={{ theme: "dark" }}
  play={pastedQuoteStaysAttributed}
/>
