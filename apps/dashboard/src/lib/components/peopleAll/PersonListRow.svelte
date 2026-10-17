<script lang="ts">
  import type { MessageSnippet, PersonRowLine } from "./peopleAllRows";
  import type { PeopleSectionKey } from "./personRanking";
  import type { NamedPeopleSignal } from "./types";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Pin from "@lucide/svelte/icons/pin";
  import { m } from "@reintersect/copy/messages";
  import { personPath } from "@reintersect/effect/schema";
  import { isViewerTimeZone, LocalTime } from "@reintersect/tiptap-svelte";
  import { Checkbox, cn, DropdownContextMenu, mergeProps, relativeAge } from "@reintersect/ui";
  import { memberPresence } from "@reintersect/zero/helpers";
  import CustomStatus from "$lib/components/memberStatus/CustomStatus.svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import PersonPrefetches from "$lib/prefetches/PersonPrefetches.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { useMemberStatus } from "$lib/presence/customStatus.svelte";
  import { testIdProps } from "$lib/utils";
  import { type PersonMenuRow, usePeopleListMenu } from "./personListMenu.svelte";

  interface Props {
    section: PeopleSectionKey;
    signal: NamedPeopleSignal;
    line: PersonRowLine;
    now: number;
    localTimes: boolean;
    selecting: boolean;
    selected: boolean;
    onToggleSelect: (signal: NamedPeopleSignal) => void;
  }

  const { section, signal, line, now, localTimes, selecting, selected, onToggleSelect }: Props =
    $props();

  const menu = usePeopleListMenu();
  const memberStatus = useMemberStatus(() => memberPresence(signal.person));
  const intent = usePrefetchIntent();
  const rowId = $derived(`${section}:${signal.personId}`);
  const conversation = $derived(signal.person.fromConversations[0]);
  const unread = $derived(
    (conversation?.unreadCount ?? 0) > 0 || conversation?.markedUnreadAt != null,
  );
  const menuShown = $derived(menu.isOpenFor(rowId));

  const menuRow: PersonMenuRow = {
    get signal() {
      return signal;
    },
  };

  $effect(() => menu.register(rowId, () => menuRow));

  const snippetText = (snippet: MessageSnippet) => {
    if (snippet.kind === "call") return m.people_all_line_call();
    if (snippet.kind === "attachment") {
      return snippet.mine ? m.people_all_line_attachment_mine() : m.people_all_line_attachment();
    }

    return snippet.mine ? m.people_all_line_mine({ line: snippet.text }) : snippet.text;
  };

  const lineText = $derived.by(() => {
    if (line.kind === "waiting") {
      return line.snippet === null
        ? m.people_all_reason_waiting()
        : m.people_all_reason_waiting_line({ line: snippetText(line.snippet) });
    }
    if (line.kind === "promise") {
      return line.overdue
        ? m.people_all_reason_promise_overdue({ text: line.text })
        : m.people_all_reason_promise_due({ text: line.text });
    }
    if (line.kind === "unread") {
      return line.snippet === null
        ? m.people_all_reason_unread({ count: line.count })
        : m.people_all_reason_unread_line({ count: line.count, line: snippetText(line.snippet) });
    }
    if (line.kind === "message") return snippetText(line.snippet);
    if (line.kind === "title") return line.text;

    return undefined;
  });
  const strong = $derived(
    !signal.muted && (unread || signal.waitingOnYou || signal.duePromise !== null),
  );
  const neverTalked = $derived(signal.lastMessage === null);
  const timeZone = $derived(signal.person.timeZone);
  const showLocalTime = $derived(localTimes && timeZone != null && !isViewerTimeZone(timeZone));
  const lastDm = $derived(
    signal.lastMessage === null
      ? undefined
      : relativeAge(signal.lastMessage.message.createdAt, now, "narrow"),
  );
  const actionsLabel = $derived(m.common_a11y_actions_for({ name: signal.name }));
</script>

{#if intent.active && !selecting}
  <PersonPrefetches id={signal.personId} />
{/if}

<div class="@container" data-person-row={rowId} {...testIdProps("peopleAllRow")}>
  <div
    class={cn(
      "group/person-row relative -mx-3 flex min-h-10 items-center gap-3 rounded-md px-3 transition-colors hover:bg-muted/50",
      (selected || menuShown) && "bg-muted/50",
    )}
  >
    {#if selecting}
      <Checkbox
        checked={selected}
        onCheckedChange={() => onToggleSelect(signal)}
        aria-label={m.people_all_select_person({ name: signal.name })}
      />
    {/if}
    <a
      href={personPath({ personId: signal.personId })}
      class="flex min-w-0 flex-1 items-center gap-3 py-2"
      onclick={(event) => {
        if (!selecting) return;
        event.preventDefault();
        onToggleSelect(signal);
      }}
      {@attach intent.attach}
    >
      <AvatarWrapper
        sizes="20px"
        memberId={signal.personId}
        user={signal.person.user}
        class="size-5 shrink-0"
        presence
      />
      <span class="flex min-w-0 flex-1 flex-col @md:flex-row @md:items-center @md:gap-2">
        <span class="flex min-w-0 items-center gap-1.5">
          <span
            class={cn(
              "min-w-0 truncate text-sm",
              strong && "font-medium",
              signal.muted && "text-muted-foreground",
            )}
          >
            {signal.name}
          </span>
          {#if memberStatus.displayed}
            <CustomStatus status={memberStatus.displayed} class="shrink-0" />
          {/if}
        </span>
        {#if lineText}
          <span class="min-w-0 truncate text-[13px] text-muted-foreground">{lineText}</span>
        {/if}
      </span>
      <span class="flex shrink-0 items-center gap-1.5 text-muted-foreground">
        {#if signal.pinPosition !== null}
          <Pin class="size-3" aria-label={m.people_pinned()} />
        {/if}
        {#if signal.muted}
          <BellOff class="size-3" aria-label={m.people_all_muted()} />
        {/if}
        {#if neverTalked}
          <span class="text-[11px] font-medium">{m.people_all_never_talked()}</span>
        {/if}
        {#if showLocalTime}
          <span class="hidden text-[11px] tabular-nums @md:inline" data-local-time="">
            <LocalTime {timeZone} />
          </span>
        {/if}
        {#if lastDm}
          <span class="w-14 text-right text-[11px] tabular-nums">{lastDm}</span>
        {/if}
      </span>
    </a>
    {#if !selecting}
      <DropdownContextMenu.Button>
        {#snippet child({ props })}
          <button
            {...mergeProps({ onclick: () => menu.openFrom(rowId) }, props)}
            type="button"
            class={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground [@media(pointer:coarse)]:size-9",
              menuShown && "bg-muted text-foreground",
            )}
            aria-label={actionsLabel}
          >
            <Ellipsis class="size-4" />
          </button>
        {/snippet}
      </DropdownContextMenu.Button>
    {/if}
  </div>
</div>
