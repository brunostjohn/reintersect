<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import { PLAY_WAIT, waitUntilShown } from "$lib/components/storyPlay";
  import StagedMessageRowPlayground from "./StagedMessageRowPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Staged message rows",
    component: StagedMessageRowPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const STATUS_GAP_PX = 4;

  const PUBLISHED_PENDING_MEMO_PX = 80;

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const stagedRow = (canvasElement: HTMLElement) =>
    canvasElement.querySelector<HTMLElement>('[data-chat-staged="theo-staged"]');

  const stagedRows = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll('[data-chat-staged="theo-staged"]').length;

  const deletesInline = async ({ canvasElement }: PlayContext) => {
    const row = stagedRow(canvasElement);
    if (row === null) throw new Error("The staged row is missing");

    await expect(within(row).getByText(m.circle_chat_stream_staged_not_sent())).toBeVisible();
    await expect(row.querySelector(".animate-spin")).toBeNull();
    await expect(
      within(row).queryByRole("button", { name: m.common_actions_try_again() }),
    ).toBeNull();
    await userEvent.click(within(row).getByRole("button", { name: m.common_actions_delete() }));
    await waitFor(() => expect(stagedRows(canvasElement)).toBe(0), PLAY_WAIT);
  };

  const retriesInline = async ({ canvasElement }: PlayContext) => {
    const line = canvasElement.querySelector<HTMLElement>(
      '[data-chat-staged="theo-staged"] [data-staged-status="failed"]',
    );
    if (line === null) throw new Error("The failed status line is missing");

    await expect(
      within(line)
        .getAllByRole("button")
        .map(({ textContent }) => textContent?.trim()),
    ).toEqual([m.common_actions_try_again(), m.common_actions_delete()]);
    await expect(canvasElement.querySelector(".animate-spin")).toBeNull();
    await userEvent.click(within(line).getByRole("button", { name: m.common_actions_try_again() }));
    await waitFor(
      () => expect(canvasElement.querySelectorAll("[data-story-retried]").length).toBe(1),
      PLAY_WAIT,
    );
  };

  const deletesWhatFailedElsewhere = async ({ canvasElement }: PlayContext) => {
    const row = stagedRow(canvasElement);
    if (row === null) throw new Error("The staged row is missing");

    const status = await within(row).findByText(
      m.circle_chat_stream_staged_not_sent_elsewhere(),
      {},
      PLAY_WAIT,
    );

    await expect(status.closest("[data-staged-status]")?.getAttribute("data-staged-status")).toBe(
      "failedElsewhere",
    );
    await expect(
      row.querySelector("[data-staged-tray]")?.classList.contains("opacity-60") ?? false,
    ).toBe(true);
    await expect(row.querySelectorAll(".animate-spin").length).toBe(0);
    await expect(row.querySelectorAll("[data-staged-summary-slot]").length).toBe(0);
    await expect(
      within(row).queryAllByRole("button", { name: m.common_actions_try_again() }).length,
    ).toBe(0);

    const remove = await within(row).findByRole(
      "button",
      { name: m.common_actions_delete() },
      PLAY_WAIT,
    );

    await userEvent.click(remove);
    await waitFor(() => expect(stagedRows(canvasElement)).toBe(0), PLAY_WAIT);
  };

  const memoHugsItsStatus = async ({ canvasElement }: PlayContext) => {
    const row = stagedRow(canvasElement);
    const memo = row?.querySelector('[data-staged-upload="voice"]');
    const status = row?.querySelector("[data-staged-status]");
    if (!(memo && status)) throw new Error("The memo or its status line is missing");

    await expect(row?.querySelectorAll("[data-staged-summary-slot]").length).toBe(0);
    await expect(
      Math.round(status.getBoundingClientRect().top - memo.getBoundingClientRect().bottom),
    ).toBe(STATUS_GAP_PX);
  };

  const memoHoldsThePublishedHeight = async ({ canvasElement }: PlayContext) => {
    const memo = stagedRow(canvasElement)?.querySelector('[data-staged-upload="voice"]');
    if (!memo) throw new Error("The staged memo is missing");

    await expect(Math.round(memo.getBoundingClientRect().height)).toBe(PUBLISHED_PENDING_MEMO_PX);
  };

  const queuedMemoHoldsThePublishedHeight = async ({ canvasElement }: PlayContext) => {
    const row = stagedRow(canvasElement);
    const memo = row?.querySelector('[data-staged-upload="voice"]');
    const queued = row?.querySelector('[data-staged-status="queued"]');
    if (!(memo && queued)) throw new Error("The queued memo is missing");

    const height = queued.getBoundingClientRect().bottom - memo.getBoundingClientRect().top;

    await expect(Math.round(height)).toBe(PUBLISHED_PENDING_MEMO_PX);
    await expect(row?.querySelector("[data-staged-summary-slot]")).toBeNull();
  };

  const waitsBehindTheUpload = async ({ canvasElement }: PlayContext) => {
    const row = stagedRow(canvasElement);
    if (row === null) throw new Error("The queued row is missing");

    await expect(within(row).getByText(m.circle_chat_stream_staged_queued())).toBeVisible();
    await expect(
      canvasElement.querySelector('[data-chat-staged="theo-head"] [data-staged-upload="file"]'),
    ).not.toBeNull();
  };

  const showsFileProgress = async ({ canvasElement }: PlayContext) => {
    const bars = canvasElement.querySelectorAll<HTMLElement>(
      '[data-chat-staged="theo-staged"] [data-staged-upload="file"] [data-staged-progress] > span > span',
    );

    await expect([...bars].map(({ style }) => style.width)).toEqual(["38%", ""]);
  };

  const showsFilesFinishing = async ({ canvasElement }: PlayContext) => {
    const bars = canvasElement.querySelectorAll<HTMLElement>(
      '[data-chat-staged="theo-staged"] [data-staged-upload="file"] [data-staged-progress] > span > span',
    );

    await expect([...bars].map(({ style }) => style.width)).toEqual(["100%", "100%"]);
  };

  const offersOnlyDelete = async ({ canvasElement }: PlayContext) => {
    const row = stagedRow(canvasElement);
    if (row === null) throw new Error("The staged row is missing");

    await expect(within(row).queryByRole("button", { name: m.common_actions_edit() })).toBeNull();
    await expect(within(row).queryByRole("button", { name: m.common_actions_reply() })).toBeNull();

    await userEvent.click(within(row).getByRole("button", { name: m.common_a11y_more_options() }));

    const menu = within(canvasElement.ownerDocument.body);
    const remove = await menu.findByRole("menuitem", { name: m.common_actions_delete() });

    await waitUntilShown(() => remove);
    await expect(menu.getAllByRole("menuitem").length).toBe(1);
    await userEvent.click(remove);
    await waitFor(() => expect(stagedRows(canvasElement)).toBe(0), PLAY_WAIT);
  };
</script>

<Story
  name="Uploading with progress, dark"
  args={{ scenario: "uploading", theme: "dark" }}
  play={showsFileProgress}
/>

<Story name="Uploading with progress, light" args={{ scenario: "uploading", theme: "light" }} />

<Story
  name="Uploading with progress, phone"
  args={{ scenario: "uploading", theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Files sent, finishing at 100%, dark"
  args={{ scenario: "finishing", theme: "dark" }}
  play={showsFilesFinishing}
/>

<Story
  name="Files sent, finishing at 100%, light"
  args={{ scenario: "finishing", theme: "light" }}
/>

<Story name="Uploading on another device, dark" args={{ scenario: "elsewhere", theme: "dark" }} />

<Story
  name="Voice memo uploading, dark"
  args={{ scenario: "memo", theme: "dark" }}
  play={memoHoldsThePublishedHeight}
/>

<Story
  name="Voice memo uploading, phone"
  args={{ scenario: "memo", theme: "dark" }}
  globals={PHONE}
  play={memoHoldsThePublishedHeight}
/>

<Story name="Images uploading, light" args={{ scenario: "album", theme: "light" }} />

<Story name="Video uploading, dark" args={{ scenario: "video", theme: "dark" }} />

<Story name="Grouped under your last message, dark" args={{ scenario: "grouped", theme: "dark" }} />

<Story
  name="Only Delete in the menu, dark"
  args={{ scenario: "uploading", theme: "dark" }}
  play={offersOnlyDelete}
/>

<Story name="Not sent, dark" args={{ scenario: "notSent", theme: "dark" }} play={deletesInline} />

<Story name="Not sent, light" args={{ scenario: "notSent", theme: "light" }} />

<Story name="Not sent, phone" args={{ scenario: "notSent", theme: "dark" }} globals={PHONE} />

<Story
  name="Voice memo not sent, dark"
  args={{ scenario: "notSentMemo", theme: "dark" }}
  play={memoHugsItsStatus}
/>

<Story
  name="Voice memo not sent, phone"
  args={{ scenario: "notSentMemo", theme: "dark" }}
  globals={PHONE}
  play={memoHugsItsStatus}
/>

<Story
  name="Upload failed, Try again and Delete, dark"
  args={{ scenario: "failed", theme: "dark" }}
  play={retriesInline}
/>

<Story
  name="Upload failed, Try again and Delete, light"
  args={{ scenario: "failed", theme: "light" }}
/>

<Story
  name="Upload failed, Try again and Delete, phone"
  args={{ scenario: "failed", theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Voice memo upload failed, dark"
  args={{ scenario: "failedMemo", theme: "dark" }}
  play={memoHugsItsStatus}
/>

<Story
  name="Not sent from your other device, dark"
  args={{ scenario: "failedElsewhere", theme: "dark" }}
  play={deletesWhatFailedElsewhere}
/>

<Story
  name="Not sent from your other device, phone"
  args={{ scenario: "failedElsewhere", theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Queued behind an upload, dark"
  args={{ scenario: "queued", theme: "dark" }}
  play={waitsBehindTheUpload}
/>

<Story name="Queued behind an upload, light" args={{ scenario: "queued", theme: "light" }} />

<Story
  name="Queued behind an upload, phone"
  args={{ scenario: "queued", theme: "dark" }}
  globals={PHONE}
/>

<Story name="Queued with its own files, dark" args={{ scenario: "queuedFiles", theme: "dark" }} />

<Story
  name="Voice memo queued behind an upload, dark"
  args={{ scenario: "queuedMemo", theme: "dark" }}
  play={queuedMemoHoldsThePublishedHeight}
/>

<Story
  name="Voice memo queued behind an upload, phone"
  args={{ scenario: "queuedMemo", theme: "dark" }}
  globals={PHONE}
/>
