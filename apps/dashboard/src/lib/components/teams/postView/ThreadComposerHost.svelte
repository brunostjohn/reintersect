<script lang="ts">
  import type { OverlayGeometry } from "$lib/components/zero";
  import type { EmojiPick } from "$lib/customEmoji";
  import { createId } from "@paralleldrive/cuid2";
  import { createUlid } from "@reintersect/database/ulid";
  import { createTiptap, getDocStatus, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { Separator } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { watch } from "runed";
  import { toast } from "svelte-sonner";
  import { MentionShareGate, useMentionShareGate } from "$lib/components/mentionShareGate";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import CreateNewThreadReply from "$lib/components/teams/postView/CreateNewThreadReply.svelte";
  import { useThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
  import { ThreadOverlayPlacement } from "$lib/components/teams/postView/threadOverlayPlacement.svelte";
  import {
    useComposerAnchor,
    useOverlayPin,
    useRowRemeasure,
    useRowSync,
    useZero,
    useZeroQuery,
  } from "$lib/components/zero";
  import { insertPickedEmoji } from "$lib/customEmoji";
  import { useLocalEditorDraft, useTyping } from "$lib/hooks";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import { standardErrorHandler, testIdProps } from "$lib/utils";

  const SEND_PIN_WINDOW_MS = 2000;

  interface Props {
    postId: string;
    teamId: string;
    rootReplyId: string;
    geometry: OverlayGeometry;
  }

  const { postId, teamId, rootReplyId, geometry }: Props = $props();

  const z = useZero();
  const composer = useThreadComposerState();
  const shell = useAppShellContext();
  const composerAnchor = useComposerAnchor();
  const remeasureRow = useRowRemeasure();
  const rowSync = useRowSync();

  const rootReply = useZeroQuery(
    () => queries.replies.replyPresenceById({ id: rootReplyId, postId, teamId }),
    { ttl: "1m" },
  );

  const threadScope = $derived({ kind: "reply", postId, commentId: rootReplyId } as const);
  const typing = useTyping(() => threadScope);

  const tiptap = createTiptap({
    type: "comments",
    placeholder: "Leave a reply...",
    onSend: () => handleSend(),
    onContentChangeSync: () => {
      if (tiptap.isFocused) typing.startTyping();
    },
  });
  useLocalEditorDraft({ scope: "reply", id: () => rootReplyId, controller: tiptap });
  const readyToSend = tiptap.derived((editor) => getDocStatus(editor.state.doc).ready);

  let focusWithinHost = $state(false);
  let inView = $state(false);
  let emojiPickerOpen = $state(false);
  let sendArmedAt = Number.NEGATIVE_INFINITY;
  const sendRecentlyArmed = () => performance.now() - sendArmedAt < SEND_PIN_WINDOW_MS;
  const isEngaged = () => focusWithinHost || emojiPickerOpen || sendRecentlyArmed();

  $effect(() => {
    composer.setEngagedInView(rootReplyId, inView && (focusWithinHost || emojiPickerOpen));
    return () => composer.setEngagedInView(rootReplyId, false);
  });

  const placement = new ThreadOverlayPlacement({
    geometry: () => geometry,
    slot: () => composer.slotOf(rootReplyId),
    engaged: isEngaged,
  });

  useOverlayPin({
    top: () => (placement.visible ? placement.top : null),
    active: isEngaged,
  });

  $effect(() => {
    const slot = composer.slotOf(rootReplyId);
    if (!isEngaged() || composerAnchor === undefined || slot === undefined) return;

    return composerAnchor.hold(slot.rowKey);
  });

  let previousSlotRow: HTMLElement | null = null;
  watch(
    () => composer.slotOf(rootReplyId),
    (slot) => {
      const outgoingRow = previousSlotRow;
      const incomingRow = slot?.element.closest("[data-vrow-key]");
      previousSlotRow = incomingRow instanceof HTMLElement ? incomingRow : null;
      if (outgoingRow === null || outgoingRow === previousSlotRow) return;
      if (outgoingRow.isConnected) remeasureRow?.(outgoingRow);
    },
  );

  watch(
    [
      () => composer.focusSignal(rootReplyId),
      () => composer.slotOf(rootReplyId) !== undefined,
      () => tiptap.isAttached,
      () => placement.visible,
    ],
    ([signal, hasSlot, attached, visible]) => {
      if (signal === undefined || !(hasSlot && attached && visible)) return;
      if (composer.consumedSignal(rootReplyId) === signal) return;

      composer.markConsumed(rootReplyId, signal);
      tiptap.focus(undefined, { scrollIntoView: true });
    },
  );

  watch(
    () => rootReply.notFound,
    (gone, wasGone) => {
      if (gone === wasGone) return;
      if (!gone) return;

      tiptap.clear();
      typing.stopTyping();
      toast.info("This thread is no longer available");
      composer.close(rootReplyId);
    },
  );

  const postReference = useZeroQuery(() => queries.posts.reference({ postId }));
  const shareGate = useMentionShareGate({
    audience: () => ({
      kind: "circle",
      teamId,
      name: postReference.current?.team?.name ?? "this circle",
    }),
    surface: "thread",
  });

  const handleSend = () => {
    if (rootReply.notFound) return;
    if (!getDocStatus(tiptap.editor.state.doc).ready) return;

    shareGate.guard(tiptap.getJSON(), sendAfterGate);
  };

  const sendAfterGate = () => {
    sendArmedAt = performance.now();
    const createdAt = Date.now();
    const content = trimJsonContent(tiptap.getJSON());
    const replyId = createId();
    const { server } = z.mutate(
      mutators.comment.create({
        content,
        postId,
        id: replyId,
        repliesToId: rootReplyId,
        createdAt,
        eventId: createUlid(createdAt),
        threadSubscriberId: createId(),
        postSubscriberId: createId(),
      }),
    );
    void server.then((result) => {
      if (result.type === "error") {
        standardErrorHandler("Failed to send reply", result.error);
        if (!getDocStatus(tiptap.editor.state.doc).ready) tiptap.setContent(content);
      }
    });
    rowSync?.refresh(replyId, { allowInsert: true });

    typing.stopTyping();
    tiptap.clear();
    tiptap.focus(undefined, { scrollIntoView: false });
  };

  const attachFile = () => {
    tiptap.editor.commands.attachFile();
  };

  const insertEmoji = (pick: EmojiPick) => insertPickedEmoji(tiptap.editor, pick);

  const measureOverlay = (node: HTMLElement) => {
    const publish = () => composer.setOverlayHeight(rootReplyId, node.offsetHeight);

    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(node);
    const visibility = new IntersectionObserver(
      ([entry]) => {
        inView = entry?.isIntersecting ?? false;
      },
      { root: shell.mainContent },
    );
    visibility.observe(node);
    return () => {
      observer.disconnect();
      visibility.disconnect();
    };
  };
</script>

<div
  {...testIdProps("threadComposerOverlay")}
  role="group"
  aria-label="Reply composer"
  style:position="absolute"
  style:top="{placement.top}px"
  style:left="{placement.left}px"
  style:width="{placement.width}px"
  style:pointer-events="auto"
  style:display={placement.visible ? null : "none"}
  onfocusin={() => (focusWithinHost = true)}
  onfocusout={(event) => {
    focusWithinHost =
      event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget);
  }}
  {@attach measureOverlay}
>
  <Separator />

  <TypersWrapper
    typers={typing.activeTypers}
    containerClass="px-2 pb-3 pt-3 sm:px-4 sm:pb-4 sm:pt-4"
    separatorAfter
  />

  <MentionShareGate gate={shareGate} />

  <CreateNewThreadReply
    class="pt-2"
    controller={tiptap}
    onSend={handleSend}
    onAttachFile={attachFile}
    onInsertEmoji={insertEmoji}
    {teamId}
    onEmojiPickerOpenChange={(open) => (emojiPickerOpen = open)}
    readyToSend={readyToSend.current}
  />
</div>
