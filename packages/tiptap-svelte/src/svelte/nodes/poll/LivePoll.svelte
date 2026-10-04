<script lang="ts">
  import type { PollDataAdapter, PollEditorProps, PollSnapshot } from "./types";
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import { type PollAttrs, pollDefinitionEqual } from "@reintersect/tiptap/isomorphic";
  import Button from "@reintersect/ui/components/Button";
  import DateTimePicker from "@reintersect/ui/components/DateTimePicker";
  import { cn } from "@reintersect/ui/utils";
  import { untrack } from "svelte";
  import { useContentMutations } from "#svelte/adapters/contentMutations.ts";
  import { usePollActionsAdapter } from "./dataAdapter";
  import PollCard from "./PollCard.svelte";
  import PollEditor from "./PollEditor.svelte";
  import { POLL_FOOTER_BUTTON_CLASS } from "./visual";

  interface Props {
    data: PollDataAdapter;
    attrs: PollAttrs;
    editor?: Omit<PollEditorProps, "attrs">;
    fallback?: PollSnapshot;
    onSnapshot?: (snapshot: PollSnapshot) => void;
  }

  const { data, attrs, editor, fallback, onSnapshot }: Props = $props();

  const adapter = untrack(() => data);
  const mutations = useContentMutations();
  const pollQuery = adapter.usePoll(() => ({ pollId: attrs.id }));
  const poll = $derived(pollQuery.current);
  let now = $state(Date.now());
  let deadline = $state<number | null | undefined>();
  let failure = $state(false);
  const actions = usePollActionsAdapter()?.usePollActions(() => attrs.id, {
    onResponseStart: () => {
      failure = false;
    },
    onResponseFailure: () => {
      failure = true;
    },
    onDeadlineSaved: () => {
      deadline = undefined;
    },
  });
  const memberId = $derived(adapter.selfMemberId);
  const writable = $derived(actions !== undefined && mutations.enabled);
  const expired = $derived(
    poll?.closesAt !== null && poll?.closesAt !== undefined && poll.closesAt <= now,
  );
  const isAuthor = $derived(
    poll !== undefined && memberId !== undefined && poll.createdByMemberId === memberId,
  );
  const managing = $derived(isAuthor && writable);
  const snapshot = $derived<PollSnapshot>(
    poll
      ? {
          attrs: {
            ...attrs,
            question: poll.question,
            options: poll.options.map((option) => ({ id: option.id, label: option.label })),
            allowMultiple: poll.allowMultiple,
            closesAt: poll.closesAt,
            published: true,
          },
          votes: poll.votes.map((vote) => ({
            memberId: vote.memberId,
            optionId: vote.optionId,
            name: vote.name ?? m.editor_poll_unnamed_member(),
            imageUrl: vote.imageUrl,
          })),
          closed: poll.closedAt !== null || expired,
        }
      : (fallback ?? { attrs, votes: [], closed: false }),
  );

  const pending = $derived(actions?.pending ?? false);
  const nextDeadline = $derived(
    deadline === undefined ? (poll?.closesAt ?? attrs.closesAt) : deadline,
  );
  const invalidDeadline = $derived(nextDeadline !== null && nextDeadline <= now);
  const error = $derived.by(() => {
    if (failure) return m.editor_poll_failed();
    if (pollQuery.status === "error") return m.editor_poll_load_failed();
    if (pollQuery.status === "notFound") return m.editor_poll_unavailable();
    return undefined;
  });

  $effect(() => {
    if (poll) onSnapshot?.({ ...snapshot, memberId, isAuthor: managing, pending });
  });

  $effect(() => {
    const closesAt = poll?.closesAt;
    if (!closesAt || closesAt <= now) return;
    const timeout = setTimeout(
      () => (now = Date.now()),
      Math.min(closesAt - now + 1, 2_147_483_647),
    );
    return () => clearTimeout(timeout);
  });

  const targetFromLink = (element: HTMLDivElement) => {
    if (new URL(window.location.href).searchParams.get("poll") !== attrs.id) return;
    element.scrollIntoView({ block: "center" });
    element.querySelector<HTMLElement>(`#poll-${attrs.id}`)?.focus({ preventScroll: true });
  };

  const containEditorKeys = (element: HTMLDivElement) => {
    const keydown = (event: KeyboardEvent) => {
      if (!editor) return;
      if (event.isComposing) {
        event.stopPropagation();
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        editor.onExit?.();
      }
      if (event.key === "Enter") event.stopPropagation();
    };
    element.addEventListener("keydown", keydown);
    return () => element.removeEventListener("keydown", keydown);
  };
</script>

{#snippet settings()}
  <form
    class="grid gap-1.5"
    onsubmit={(event) => {
      event.preventDefault();
      if (snapshot.closed) actions?.reopen(nextDeadline);
      else actions?.setDeadline(nextDeadline);
    }}
  >
    <label for={`${attrs.id}-live-deadline`} class="text-xs font-medium text-foreground/85"
      >{m.editor_poll_deadline()}</label
    >
    <div class="flex flex-wrap items-center gap-2">
      <DateTimePicker
        id={`${attrs.id}-live-deadline`}
        value={nextDeadline === null ? null : new Date(nextDeadline)}
        minDate={new Date()}
        datePlaceholder={m.editor_poll_deadline_pick()}
        timeLabel={m.editor_poll_deadline_time()}
        disabled={pending}
        onValueChange={(date) => {
          deadline = date.getTime();
          now = Date.now();
        }}
      />
      {#if nextDeadline !== null}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          class="h-8 px-2.5 text-[13px] text-muted-foreground hover:bg-foreground/[0.05]"
          disabled={pending}
          onclick={() => (deadline = null)}
        >
          {m.common_actions_clear()}
        </Button>
      {/if}
    </div>
    <p id={`${attrs.id}-live-deadline-hint`} class="m-0 text-xs text-muted-foreground">
      {m.editor_poll_deadline_hint({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })}
    </p>
    {#if invalidDeadline}
      <p class="m-0 text-xs text-destructive">{m.editor_poll_deadline_invalid()}</p>
    {/if}
    <div class="mt-2 flex flex-wrap items-center justify-end gap-2">
      {#if snapshot.closed}
        <Button
          type="submit"
          size="sm"
          class="h-8 px-3 text-[13px]"
          disabled={pending || invalidDeadline}
        >
          {m.editor_poll_reopen()}
        </Button>
      {:else}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          class="mr-auto h-8 px-2.5 text-[13px] text-muted-foreground hover:text-foreground"
          disabled={pending}
          onclick={() => actions?.close()}
        >
          {m.editor_poll_close()}
        </Button>
        <Button
          type="submit"
          variant="outline"
          size="sm"
          class="h-8 bg-transparent px-3 text-[13px]"
          disabled={pending || invalidDeadline || deadline === undefined}
        >
          {m.editor_poll_save_deadline()}
        </Button>
      {/if}
    </div>
  </form>
{/snippet}

{#snippet locked()}
  <span class="flex items-start gap-2 text-muted-foreground">
    <Lock class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
    <span class="min-w-0">{m.editor_poll_locked()}</span>
  </span>
  {#if editor && !pollDefinitionEqual(attrs, snapshot.attrs)}
    <button
      type="button"
      class={cn(
        POLL_FOOTER_BUTTON_CLASS,
        "ml-4 text-foreground underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground",
      )}
      onclick={() => editor.onChange(snapshot.attrs)}
    >
      {m.editor_poll_restore_definition()}
    </button>
  {/if}
{/snippet}

<div {@attach targetFromLink} {@attach containEditorKeys}>
  {#if editor && isAuthor && poll && poll.firstVotedAt === null}
    <PollEditor {attrs} {...editor} published />
  {:else}
    <PollCard
      {snapshot}
      {memberId}
      interactive={!!poll && writable}
      loading={!(poll || fallback)}
      {pending}
      {error}
      settings={managing ? settings : undefined}
      notice={editor && poll && poll.firstVotedAt !== null ? locked : undefined}
      onSelect={(optionIds) => actions?.respond(optionIds)}
    />
  {/if}
</div>
