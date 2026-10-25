<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
  import { PLAY_WAIT, waitUntilShown } from "$lib/components/storyPlay";
  import CircleChatComposerStoryHost from "./CircleChatComposerStoryHost.svelte";
  import {
    STORY_LONG_PASTE,
    STORY_TYPED_TEXT,
    STORY_UPLOAD_PROGRESS,
    storyAttachmentFiles,
    storyManyAttachmentFiles,
    storyUploadingFile,
  } from "./composerStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Composer",
    component: CircleChatComposerStoryHost,
    args: { scenario: "empty" },
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  const element = <T extends HTMLElement>(root: HTMLElement, selector: string) => {
    const found = root.querySelector<T>(selector);
    if (!found) throw new Error(`Story element ${selector} was not rendered`);

    return found;
  };

  const focusEditor = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(element(canvasElement, '[contenteditable="true"]'));
  };

  const verifyScrollBoundary = async ({ canvasElement }: PlayContext) => {
    const viewport = element(canvasElement, "[data-scroll-area-viewport]");
    await expect(getComputedStyle(viewport).overscrollBehavior).toBe("none");
  };

  const typeMessage = async (context: PlayContext) => {
    await focusEditor(context);
    await userEvent.keyboard(STORY_TYPED_TEXT);
  };

  const micBesideSend = async (context: PlayContext) => {
    const canvas = within(context.canvasElement);
    const mic = canvas.getByRole("button", { name: m.voice_memos_record() });
    const send = canvas.getByRole("button", { name: m.common_actions_send_message() });

    await expect(mic.nextElementSibling).toBe(send);
    await expect(send).toBeDisabled();
    await typeMessage(context);
    await waitFor(() => expect(send.matches(":disabled")).toBe(false), PLAY_WAIT);
    await expect(send).toBeEnabled();
    await expect(mic).toBeVisible();
    await expect(send).toBeVisible();
  };

  const sendMessage = async (context: PlayContext) => {
    await typeMessage(context);
    await userEvent.keyboard("{Enter}");
    await waitUntilShown(() =>
      within(element(context.canvasElement, "ol")).queryByText(STORY_TYPED_TEXT),
    );
  };

  const sendAndFail = async (context: PlayContext) => {
    await typeMessage(context);
    await userEvent.keyboard("{Enter}");
    await waitFor(
      () =>
        expect(element(context.canvasElement, '[contenteditable="true"]').textContent).toContain(
          STORY_TYPED_TEXT,
        ),
      PLAY_WAIT,
    );
  };

  const focusCodeBlock = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(element(canvasElement, '[contenteditable="true"] pre'));
  };

  const focusTableCell = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(element(canvasElement, '[contenteditable="true"] td p'));
  };

  const attachFiles = async ({ canvasElement }: PlayContext) => {
    await userEvent.upload(
      element<HTMLInputElement>(canvasElement, 'input[type="file"]'),
      storyAttachmentFiles(),
    );
  };

  const uploadAtKnownProgress = async ({ canvasElement }: PlayContext) => {
    await userEvent.upload(
      element<HTMLInputElement>(canvasElement, 'input[type="file"]'),
      storyUploadingFile(),
    );
    await waitFor(
      () =>
        expect(
          canvasElement.querySelectorAll(`[style*="width: ${STORY_UPLOAD_PROGRESS}%"]`).length,
        ).toBeGreaterThan(0),
      PLAY_WAIT,
    );
  };

  const attachManyFiles = async ({ canvasElement }: PlayContext) => {
    await userEvent.upload(
      element<HTMLInputElement>(canvasElement, 'input[type="file"]'),
      storyManyAttachmentFiles(),
    );
    await waitFor(
      () => expect(canvasElement.querySelectorAll("ul[data-overflow-end]").length).toBe(1),
      PLAY_WAIT,
    );
  };

  const scrollRailToMiddle = async (context: PlayContext) => {
    await attachManyFiles(context);

    const rail = element(context.canvasElement, "ul[data-overflow-end]");
    await expect(getComputedStyle(rail).overscrollBehavior).toBe("none");
    rail.scrollTo({ left: (rail.scrollWidth - rail.clientWidth) / 2 });

    await waitFor(
      () =>
        expect([
          rail.hasAttribute("data-overflow-start"),
          rail.hasAttribute("data-overflow-end"),
        ]).toEqual([true, true]),
      PLAY_WAIT,
    );
  };

  const replyWithAttachments = async (context: PlayContext) => {
    await attachFiles(context);
    await waitUntilShown(() => context.canvasElement.querySelector("[data-composer-reply]"));
  };

  const stopReplying = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Stop replying" }));
    await waitFor(
      () => expect(canvasElement.querySelectorAll("[data-composer-reply]").length).toBe(0),
      PLAY_WAIT,
    );
  };

  const wakeOnPress = async ({ canvasElement }: PlayContext) => {
    await expect(canvasElement.querySelector('[contenteditable="true"]')).toBeNull();
    await fireEvent.pointerDown(element(canvasElement, "[data-composer-placeholder-editor]"), {
      pointerType: "mouse",
      button: 0,
    });
    await waitFor(
      () =>
        expect(canvasElement.querySelector('[contenteditable="true"]')?.matches(":focus")).toBe(
          true,
        ),
      PLAY_WAIT,
    );
    await expect(element(canvasElement, '[contenteditable="true"]')).toHaveFocus();
    await expect(canvasElement.querySelector("[data-composer-placeholder]")).toBeNull();
  };

  const wakeOnHover = async ({ canvasElement }: PlayContext) => {
    await fireEvent.pointerEnter(element(canvasElement, "[data-composer-placeholder]"), {
      pointerType: "mouse",
    });
    await waitUntilShown(() => canvasElement.querySelector('[contenteditable="true"]'));
    await expect(canvasElement.querySelector("[data-composer-placeholder]")).toBeNull();
  };

  const shiftEnterOutOfHeading = async (context: PlayContext) => {
    await focusEditor(context);
    await userEvent.keyboard("/h2");
    await waitUntilShown(() =>
      within(document.body).queryByRole("menuitem", { name: /Heading 2/ }),
    );
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("Launch plan");
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
    await userEvent.keyboard("Copy is locked, shipping tomorrow");
    await waitFor(
      () =>
        expect(
          context.canvasElement.querySelector('[contenteditable="true"] > p')?.textContent,
        ).toContain("Copy is locked, shipping tomorrow"),
      PLAY_WAIT,
    );
  };

  const shiftEnterBeforeSlashBlock = async (context: PlayContext) => {
    await focusEditor(context);
    await userEvent.keyboard("Keep this paragraph");
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
    await userEvent.keyboard("/h2");
    await waitUntilShown(() =>
      within(document.body).queryByRole("menuitem", { name: /Heading 2/ }),
    );
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("Only this is a heading");
    await waitFor(() => {
      const editor = context.canvasElement;

      expect([
        editor
          .querySelector('[contenteditable="true"] > p')
          ?.textContent?.includes("Keep this paragraph"),
        editor
          .querySelector('[contenteditable="true"] > h2')
          ?.textContent?.includes("Only this is a heading"),
      ]).toEqual([true, true]);
    }, PLAY_WAIT);
  };

  const pasteLongText = async (context: PlayContext) => {
    await focusEditor(context);
    await userEvent.paste(STORY_LONG_PASTE);
  };

  const openSlashMenu = async (context: PlayContext) => {
    await focusEditor(context);
    await userEvent.keyboard("/");
  };

  const pickDeployCommand = async (context: PlayContext) => {
    await focusEditor(context);
    await userEvent.keyboard("/deploy");
    await within(document.body).findByRole("menu", {}, SETTLE);
    await userEvent.keyboard("{Enter}");
    await waitUntilShown(() => context.canvasElement.querySelector("[data-command-panel]"), SETTLE);
  };

  const tabToCommands = async (context: PlayContext) => {
    await openSlashMenu(context);
    await waitUntilShown(
      () => within(document.body).queryByRole("menuitemradio", { name: "All" }),
      SETTLE,
    );
    await userEvent.keyboard("{Tab}");
    await expect(
      within(document.body).getByRole("menuitemradio", { name: "Commands" }),
    ).toHaveAttribute("aria-checked", "true");
  };

  const GIF_POPOVER_REM = 24.75;

  const openGifPicker = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Send a GIF" }));
    const popover = await within(document.body).findByRole("dialog", {
      name: m.circle_chat_composer_gif_picker_title(),
    });
    const list = element<HTMLElement>(popover, "[data-scroll-area-viewport]");
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);

    await new Promise<void>((resolve) => setTimeout(resolve, 500));
    await expect(popover.getBoundingClientRect().height).toBeLessThanOrEqual(
      GIF_POPOVER_REM * rem + 2,
    );
    await expect(list.scrollTop).toBe(0);
  };

  const MENTION_MENU = '[data-testid="mention-suggestion-list"]';

  const offered = (selector: string) =>
    document.querySelector<HTMLElement>(`${MENTION_MENU} ${selector}`);

  const pinsReintersect = (subtitle: string) => async (context: PlayContext) => {
    await focusEditor(context);
    await userEvent.keyboard("@rein");
    await waitFor(() => {
      const first = offered("[data-mention-type]");

      expect([
        first?.getAttribute("data-mention-type"),
        first?.textContent?.includes(subtitle),
      ]).toEqual(["reintersect", true]);
    }, SETTLE);
  };

  const offersNoReintersect = async (context: PlayContext) => {
    await focusEditor(context);
    await userEvent.keyboard("@rein");
    await waitUntilShown(() => offered('[data-mention-id="team-reinvention"]'), SETTLE);
    await expect(offered('[data-mention-type="reintersect"]')).toBeNull();
  };

  const convertsTypedMention = async (context: PlayContext) => {
    await focusEditor(context);
    await userEvent.keyboard("@reintersect ");
    await waitUntilShown(
      () =>
        context.canvasElement.querySelector(
          '[contenteditable="true"] [data-mention-type="reintersect"]',
        ),
      SETTLE,
    );
  };
</script>

<Story name="Empty, dark" args={{ theme: "dark" }} play={verifyScrollBoundary} />
<Story name="Empty, light" args={{ theme: "light" }} />
<Story name="Empty, phone" args={{ theme: "dark" }} globals={PHONE} play={verifyScrollBoundary} />
<Story name="Draft typed, mic beside send" args={{ theme: "dark" }} play={micBesideSend} />
<Story
  name="Draft typed, mic beside send, phone"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={micBesideSend}
/>

<Story name="Sends on Enter" args={{ theme: "dark" }} play={sendMessage} />
<Story name="Send fails, draft comes back" args={{ scenario: "sendFails" }} play={sendAndFail} />

<Story name="Code block, Enter rule hint" args={{ scenario: "codeBlock" }} play={focusCodeBlock} />
<Story
  name="Code block, light"
  args={{ scenario: "codeBlock", theme: "light" }}
  play={focusCodeBlock}
/>
<Story name="Table cell" args={{ scenario: "table" }} play={focusTableCell} />

<Story name="Reply chip" args={{ scenario: "reply", theme: "dark" }} />
<Story name="Reply chip, light" args={{ scenario: "reply", theme: "light" }} />
<Story name="Reply chip, attachments only" args={{ scenario: "replyAttachments" }} />
<Story name="Reply chip, phone" args={{ scenario: "reply" }} globals={PHONE} />
<Story name="Reply chip, deleted message" args={{ scenario: "replyUnavailable" }} />
<Story name="Reply chip, in and out" args={{ scenario: "replyToggle", theme: "dark" }} />
<Story name="Reply chip, in and out, light" args={{ scenario: "replyToggle", theme: "light" }} />
<Story
  name="Reply chip with attachments"
  args={{ scenario: "reply", theme: "dark" }}
  play={replyWithAttachments}
/>
<Story
  name="Reply chip with attachments, phone"
  args={{ scenario: "reply" }}
  globals={PHONE}
  play={replyWithAttachments}
/>
<Story name="Reply chip clears when cancelled" args={{ scenario: "reply" }} play={stopReplying} />

<Story
  name="Shift+Enter leaves a heading"
  args={{ scenario: "slash" }}
  play={shiftEnterOutOfHeading}
/>

<Story
  name="Shift+Enter isolates slash-menu formatting"
  args={{ scenario: "slash" }}
  play={shiftEnterBeforeSlashBlock}
/>

<Story
  name="Attachments uploading, uploaded and failed"
  args={{ scenario: "attachments", theme: "dark" }}
  play={attachFiles}
/>
<Story
  name="Attachments, light"
  args={{ scenario: "attachments", theme: "light" }}
  play={attachFiles}
/>
<Story
  name="Attachments, phone"
  args={{ scenario: "attachments" }}
  globals={PHONE}
  play={attachFiles}
/>
<Story
  name="File uploading at a known percentage"
  args={{ scenario: "uploadProgress", theme: "dark" }}
  play={uploadAtKnownProgress}
/>
<Story
  name="File uploading at a known percentage, light"
  args={{ scenario: "uploadProgress", theme: "light" }}
  play={uploadAtKnownProgress}
/>
<Story
  name="Attachments overflow, scrolled to the middle"
  args={{ scenario: "manyAttachments", theme: "dark" }}
  play={scrollRailToMiddle}
/>
<Story
  name="Attachments overflow, light"
  args={{ scenario: "manyAttachments", theme: "light" }}
  play={attachManyFiles}
/>
<Story
  name="Attachments overflow, phone"
  args={{ scenario: "manyAttachments" }}
  globals={PHONE}
  play={scrollRailToMiddle}
/>
<Story name="Long paste becomes a document" args={{ scenario: "longPaste" }} play={pasteLongText} />

<Story name="Pane variant, polls available" args={{ scenario: "pane" }} play={openSlashMenu} />
<Story name="Pane placeholder above the live editor, dark" args={{ scenario: "paneParity" }} />
<Story
  name="Pane placeholder above the live editor, light"
  args={{ scenario: "paneParity", theme: "light" }}
/>
<Story
  name="Pane placeholder above the live editor, phone"
  args={{ scenario: "paneParity" }}
  globals={PHONE}
/>
<Story
  name="Pane placeholder becomes the editor on press"
  args={{ scenario: "paneDeferred" }}
  play={wakeOnPress}
/>
<Story
  name="Pane placeholder becomes the editor on hover"
  args={{ scenario: "paneDeferred" }}
  play={wakeOnHover}
/>
<Story name="Slash menu with blocks" args={{ scenario: "slash" }} play={openSlashMenu} />

<Story
  name="App commands in the slash menu"
  args={{ scenario: "commands", theme: "dark" }}
  play={openSlashMenu}
/>
<Story
  name="App commands in the slash menu, light"
  exportName="AppCommandsInTheSlashMenuLight"
  args={{ scenario: "commands", theme: "light" }}
  play={openSlashMenu}
/>
<Story
  name="App commands in the slash menu, narrow composer"
  exportName="AppCommandsInTheSlashMenuNarrow"
  args={{ scenario: "commands", width: "narrow" }}
  play={openSlashMenu}
/>
<Story
  name="App commands in the slash menu, phone"
  exportName="AppCommandsInTheSlashMenuPhone"
  args={{ scenario: "commands" }}
  globals={PHONE}
  play={openSlashMenu}
/>
<Story
  name="Tab moves the slash menu to Commands"
  args={{ scenario: "commands", theme: "dark" }}
  play={tabToCommands}
/>
<Story
  name="App command picked from the slash menu"
  args={{ scenario: "commands", theme: "dark" }}
  play={pickDeployCommand}
/>

<Story
  name="Mention menu, Reintersect pinned"
  args={{ theme: "dark" }}
  play={pinsReintersect(m.mentions_reintersect_subtitle())}
/>
<Story
  name="Mention menu, Reintersect pinned, light"
  args={{ theme: "light" }}
  play={pinsReintersect(m.mentions_reintersect_subtitle())}
/>
<Story
  name="Mention menu, Reintersect pinned, phone"
  globals={PHONE}
  play={pinsReintersect(m.mentions_reintersect_subtitle())}
/>
<Story
  name="Mention menu, no model connected"
  args={{ model: "none" }}
  play={pinsReintersect(m.mentions_reintersect_subtitle_no_model())}
/>
<Story
  name="Mention menu, model needs sign in"
  args={{ model: "stale" }}
  play={pinsReintersect(m.mentions_reintersect_subtitle_stale())}
/>
<Story name="Typing reintersect and a space makes the mention" play={convertsTypedMention} />
<Story
  name="Pane, mention menu, Reintersect pinned"
  args={{ scenario: "pane" }}
  play={pinsReintersect(m.mentions_reintersect_subtitle())}
/>
<Story
  name="Pane, mention menu, no model connected"
  args={{ scenario: "pane", model: "none" }}
  play={pinsReintersect(m.mentions_reintersect_subtitle_no_model())}
/>
<Story
  name="Connected to Slack, Reintersect not offered"
  args={{ connection: "slack" }}
  play={offersNoReintersect}
/>
<Story
  name="Pane, connected to Slack, Reintersect not offered"
  args={{ scenario: "pane", connection: "slack" }}
  play={offersNoReintersect}
/>
<Story name="GIF picker open" args={{ scenario: "gif" }} play={openGifPicker} />
