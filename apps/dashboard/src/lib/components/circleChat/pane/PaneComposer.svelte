<script module lang="ts">
  const PLACEHOLDER_SELECTOR = "[data-composer-placeholder]";

  const EDITOR_SELECTOR = "[data-composer-placeholder-editor]";

  const isTypingTarget = (target: EventTarget | null) =>
    (target instanceof HTMLElement && target.isContentEditable) ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement;

  const typesText = (event: KeyboardEvent) =>
    event.key.length === 1 &&
    !event.isComposing &&
    !(event.metaKey || event.ctrlKey || event.altKey);

  const within = (event: Event, selector: string) =>
    event.target instanceof Element && event.target.closest(selector) !== null;
</script>

<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { Attachment } from "svelte/attachments";
  import type { ReplyWithContent } from "$lib/components/circleChat/quotes/types";
  import { m } from "@reintersect/copy/messages";
  import { flushSync, untrack } from "svelte";
  import { on } from "svelte/events";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import ChatComposerPlaceholder from "$lib/components/circleChat/composer/ChatComposerPlaceholder.svelte";
  import CircleChatComposer from "$lib/components/circleChat/composer/CircleChatComposer.svelte";
  import { shouldAutofocusComposer } from "$lib/composerAutofocus";
  import { hasPaneDraft } from "./paneDraft";

  interface Props {
    teamId: string;
    circleName: string;
    circleEmoji?: string | null;
    postId: string;
    ready: boolean;
    sliding?: boolean;
    autofocus?: boolean;
  }

  const {
    teamId,
    circleName,
    circleEmoji = null,
    postId,
    ready,
    sliding = false,
    autofocus = shouldAutofocusComposer(),
  }: Props = $props();

  const auth = useAuthContext();
  const interaction = useChatInteraction();
  const placeholder = m.circle_chat_pane_composer_placeholder();
  const queued: { insert: ReadonlyArray<JSONContent> | null } = { insert: null };

  let woken = $state(
    untrack(() => hasPaneDraft({ orgId: auth.orgId, memberId: auth.memberId, id: postId })),
  );
  let focusPending = $state(untrack(() => autofocus));
  let focusQueued = $state(false);
  let composer = $state<ReturnType<typeof CircleChatComposer>>();

  const live = $derived(woken || ready);

  const wake = () => {
    woken = true;
  };

  const wakeNow = () => {
    if (!live) flushSync(wake);
  };

  const focusNow = () => {
    wakeNow();
    composer?.focus();
  };

  export const focus = () => {
    if (composer !== undefined) {
      composer.focus();
      return;
    }

    focusQueued = true;
    wake();
  };

  const bindInsert = (insert: ReplyWithContent) => {
    const release = interaction.bindComposer(insert);
    const pending = queued.insert;

    queued.insert = null;
    if (pending !== null) requestAnimationFrame(() => insert(pending));

    return release;
  };

  const intent: Attachment<HTMLElement> = (node) => {
    const removers = [
      on(node, "pointerenter", (event) => {
        if (event.pointerType !== "touch" && !sliding) wake();
      }),
      on(node, "pointerdown", (event) => {
        if (event.pointerType !== "mouse" || !within(event, EDITOR_SELECTOR)) {
          wakeNow();
          return;
        }

        event.preventDefault();
        focusNow();
      }),
      on(node, "dragenter", wakeNow),
    ];

    return () => {
      for (const remove of removers) remove();
    };
  };

  $effect(() => {
    if (live) return;

    return interaction.bindComposer((content) => {
      queued.insert = content;
      wake();
    });
  });

  $effect(() => {
    if (interaction.replyTarget !== null) wake();
  });

  $effect(() => {
    if (!focusQueued || composer === undefined) return;

    focusQueued = false;
    untrack(() => composer?.focus());
  });

  $effect(() => {
    if (live || !focusPending) return;

    const cancel = (event: Event) => {
      if (!within(event, PLACEHOLDER_SELECTOR)) focusPending = false;
    };
    const typeAhead = (event: KeyboardEvent) => {
      if (typesText(event) && !isTypingTarget(event.target)) focusNow();
    };
    const removers = [
      on(document, "pointerdown", cancel, { capture: true }),
      on(document, "focusin", cancel),
      on(document, "keydown", typeAhead, { capture: true }),
    ];

    return () => {
      for (const remove of removers) remove();
    };
  });
</script>

{#if live}
  <CircleChatComposer
    bind:this={composer}
    {teamId}
    {circleName}
    {circleEmoji}
    {postId}
    {placeholder}
    replyTarget={interaction.replyTarget}
    onclearreply={interaction.clearReply}
    oneditlast={interaction.editLastOwnMessage}
    {bindInsert}
    autofocus={focusPending}
  />
{:else}
  <ChatComposerPlaceholder {placeholder} focused={focusPending} {intent} />
{/if}
