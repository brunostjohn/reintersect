<script lang="ts">
  import type { CustomEmojiRecord } from "@reintersect/tiptap-svelte";
  import { m } from "@reintersect/copy/messages";
  import { CUSTOM_EMOJI_NAME_MAX_LENGTH } from "@reintersect/effect/schema";
  import { isStandardEmojiShortcode } from "@reintersect/tiptap/isomorphic/emoji";
  import { Option } from "effect";
  import {
    CUSTOM_EMOJI_ALIAS_ISSUE_COPY,
    normalizeCustomEmojiName,
    validateCustomEmojiAlias,
  } from "./customEmojiName";
  import { useCustomEmojiNameCheck } from "./customEmojiNameCheck.svelte";

  interface Props {
    row: CustomEmojiRecord;
    onCancel: () => void;
    onAdd: (name: string) => void;
  }

  const { row, onCancel, onAdd }: Props = $props();

  let draft = $state("");

  const nameCheck = useCustomEmojiNameCheck(() => ({
    draft: draft.length > 0 ? draft : undefined,
  }));
  const draftIssue = $derived(
    draft.length > 0
      ? validateCustomEmojiAlias({
          name: draft,
          isReserved: isStandardEmojiShortcode,
          isTaken: nameCheck.isTaken,
          aliasCount: row.aliases.length,
        })
      : Option.none(),
  );
  const issueId = $derived(`custom-emoji-alias-${row.id}`);

  const cancel = () => {
    draft = "";
    onCancel();
  };

  const save = () => {
    const name = normalizeCustomEmojiName(draft);

    if (name.length === 0) {
      cancel();
      return;
    }
    if (Option.isSome(draftIssue)) return;

    draft = "";
    onAdd(name);
  };

  const handleKeydown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      nameCheck.whenSettled(save);
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    }
  };

  const focusOnMount = (node: HTMLElement) => {
    node.focus();
  };
</script>

<span class="max-w-full shrink-0 font-mono text-[13px] text-foreground">
  :<input
    bind:value={draft}
    placeholder="alias"
    aria-label={m.settings_workspace_emoji_alias_input_label({ shortcode: `:${row.name}:` })}
    aria-invalid={Option.isSome(draftIssue)}
    aria-describedby={Option.isSome(draftIssue) ? issueId : undefined}
    class="min-w-[5ch] max-w-[33ch] border-0 bg-transparent p-0 leading-[inherit] text-foreground caret-foreground placeholder:text-muted-foreground/60 shadow-none outline-none ring-0 [field-sizing:content] focus:outline-none focus-visible:ring-0"
    autocapitalize="none"
    autocomplete="off"
    spellcheck={false}
    maxlength={CUSTOM_EMOJI_NAME_MAX_LENGTH}
    size={Math.max(draft.length, 5)}
    onkeydown={handleKeydown}
    onblur={cancel}
    {@attach focusOnMount}
  >:
</span>
{#if Option.isSome(draftIssue)}
  <p id={issueId} class="w-full text-[13px] text-destructive" role="alert">
    {CUSTOM_EMOJI_ALIAS_ISSUE_COPY[draftIssue.value]}
  </p>
{/if}
