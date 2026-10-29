<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { StoryThreadRefusal } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Textarea } from "@reintersect/ui";
  import {
    STORY_COMPOSE_LIMIT,
    STORY_COMPOSE_PROMPT_MAX_LENGTH,
  } from "@reintersect/zero/mutations";
  import { Option } from "effect";
  import { storyThreadPrompt } from "./storyCompose";

  interface Props {
    prompt?: string;
    refusal?: StoryThreadRefusal | null;
    pending?: boolean;
    onsubmit: (prompt: string) => void;
    class?: string;
  }

  let {
    prompt = $bindable(""),
    refusal = null,
    pending = false,
    onsubmit,
    class: className,
  }: Props = $props();

  const id = $props.id();

  const ready = $derived(Option.isSome(storyThreadPrompt(prompt)));
  const message = $derived(
    refusal === "limit"
      ? m.stories_thread_limit({ count: STORY_COMPOSE_LIMIT })
      : m.stories_thread_start_failed(),
  );
  const describedBy = $derived(refusal === null ? `${id}-hint` : `${id}-hint ${id}-refusal`);

  const focusOnMount: Attachment<HTMLTextAreaElement> = (textarea) => {
    textarea.focus({ preventScroll: true });
  };

  const submit = () => {
    if (pending) return;

    Option.match(storyThreadPrompt(prompt), {
      onNone: () => undefined,
      onSome: onsubmit,
    });
  };

  const submitOnModEnter = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;

    event.preventDefault();
    submit();
  };
</script>

<form
  class={cn("flex flex-col gap-2", className)}
  onsubmit={(event) => {
    event.preventDefault();
    submit();
  }}
  data-find-thread-form=""
>
  <Textarea
    bind:value={prompt}
    {@attach focusOnMount}
    rows={3}
    maxlength={STORY_COMPOSE_PROMPT_MAX_LENGTH}
    placeholder={m.stories_thread_prompt_label()}
    aria-label={m.stories_thread_prompt_label()}
    aria-describedby={describedBy}
    aria-invalid={refusal === null ? undefined : true}
    class="min-h-0 resize-none border-border/70 px-2.5 py-2 leading-5 focus-visible:ring-offset-0"
    onkeydown={submitOnModEnter}
    data-find-thread-prompt=""
  />

  {#if refusal !== null}
    <p
      id="{id}-refusal"
      role="alert"
      class="m-0 text-pretty text-[13px] leading-5 text-destructive dark:text-red-400"
      data-find-thread-refusal={refusal}
    >
      {message}
    </p>
  {/if}

  <div class="flex items-center justify-between gap-3">
    <p id="{id}-hint" class="m-0 min-w-0 truncate text-xs text-muted-foreground">
      {m.stories_thread_prompt_hint()}
    </p>
    <Button
      type="submit"
      size="sm"
      class="h-8 shrink-0 bg-brand-600 px-3 text-[13px] text-white hover:bg-brand-700 [@media(pointer:coarse)]:h-9"
      disabled={!ready || pending}
      data-find-thread-submit=""
    >
      {m.stories_thread_submit()}
    </Button>
  </div>
</form>
