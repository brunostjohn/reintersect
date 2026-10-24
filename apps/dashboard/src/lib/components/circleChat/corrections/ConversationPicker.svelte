<script module lang="ts">
  const PICKER_LIMIT = 20;
  const SEARCH_DEBOUNCE_MS = 150;
  const NEW_VALUE = "__new-conversation";
  const SUBMENU_TRIGGER_SELECTOR = '[role="menuitem"][aria-haspopup="menu"]';
  const ITEM_CLASS =
    "gap-2 rounded-lg px-2 py-1.5 text-[13px] aria-selected:bg-muted/50 aria-selected:text-primary max-md:min-h-10";
</script>

<script lang="ts">
  import type { ConversationTarget } from "./correctionOptions";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { Command, cn, Skeleton } from "@reintersect/ui";
  import { getCircleChatConversationsPageQuery } from "@reintersect/zero";
  import { Debounced } from "runed";
  import { conversationsSearchTerm } from "$lib/components/circleChat/conversations/conversationsFilters";
  import PhaseGlyph from "$lib/components/circleChat/primitives/PhaseGlyph.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { pickerConversations } from "./correctionOptions";

  interface Props {
    teamId: string;
    label: string;
    exclude: ReadonlyArray<string>;
    inMenu?: boolean;
    autofocus?: boolean;
    onpick: (target: ConversationTarget) => void;
    onnew?: () => void;
  }

  const {
    teamId,
    label,
    exclude,
    inMenu = true,
    autofocus = false,
    onpick,
    onnew,
  }: Props = $props();

  let query = $state("");
  let input = $state<HTMLInputElement | null>(null);

  const search = new Debounced(() => conversationsSearchTerm(query), SEARCH_DEBOUNCE_MS);
  const results = useZeroQuery(
    () =>
      getCircleChatConversationsPageQuery({
        teamId,
        tab: "all",
        search: search.current,
        dir: "backward",
        limit: PICKER_LIMIT,
        start: null,
      }),
    { ttl: "1m" },
  );

  const options = $derived(pickerConversations(results.current ?? [], exclude));
  const failed = $derived(results.error !== undefined);
  const loading = $derived(options.length === 0 && !results.complete && !failed);

  $effect(() => {
    if (autofocus) input?.focus({ preventScroll: true });
  });

  const keepKeysFromMenu = (event: KeyboardEvent) => {
    const leavesSubmenu = event.key === "ArrowLeft" && query.length === 0;

    if (event.key === "Escape" || event.key === "Tab" || leavesSubmenu) return;

    event.stopPropagation();
  };

  const reclaimFocus = (event: PointerEvent & { currentTarget: HTMLElement }) => {
    if (autofocus && !event.currentTarget.contains(document.activeElement)) {
      input?.focus({ preventScroll: true });
    }
  };

  const focusAfterTriggerClick = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    if (event.target.closest(SUBMENU_TRIGGER_SELECTOR) === null) return;

    input?.focus({ preventScroll: true });
  };
</script>

<svelte:document onclick={inMenu && autofocus ? focusAfterTriggerClick : undefined} />

<Command.Root
  {label}
  shouldFilter={false}
  disableInitialScroll
  class="bg-transparent text-primary"
  onkeydown={inMenu ? keepKeysFromMenu : undefined}
  onpointerenter={inMenu ? reclaimFocus : undefined}
  data-conversation-picker=""
>
  <Command.Input
    bind:ref={input}
    bind:value={query}
    placeholder={m.circle_chat_machine_picker_search()}
    class="h-10 md:text-[13px]"
  />

  <Command.List
    class="p-1 max-md:max-h-none md:max-h-[min(18rem,calc(var(--bits-menu-content-available-height,100dvh)-3.5rem))]"
  >
    {#if onnew}
      <Command.Item value={NEW_VALUE} onSelect={onnew} class={ITEM_CLASS}>
        <Plus class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="min-w-0 flex-1 truncate">{m.circle_chat_machine_picker_new()}</span>
      </Command.Item>
    {/if}

    {#each options as option (option.postId)}
      <Command.Item value={option.postId} onSelect={() => onpick(option)} class={ITEM_CLASS}>
        {#if option.phase === null}
          <span class="size-3.5 shrink-0" aria-hidden="true"></span>
        {:else}
          <PhaseGlyph phase={option.phase} />
        {/if}
        <span class={cn("min-w-0 flex-1 truncate", option.machineTitle && "text-muted-foreground")}>
          {option.title}
        </span>
      </Command.Item>
    {/each}
  </Command.List>

  {#if loading}
    <div class="flex flex-col gap-1 px-1 pb-1" aria-hidden="true">
      {#each [0, 1] as index (index)}
        <div class="flex h-8 items-center gap-2 px-2">
          <Skeleton class="size-3.5 shrink-0 rounded-full" />
          <Skeleton class={cn("h-3", index === 0 ? "w-3/4" : "w-1/2")} />
        </div>
      {/each}
    </div>
  {:else if failed}
    <p
      class="flex items-center justify-center gap-1.5 px-3 pb-4 pt-2 text-[13px] text-muted-foreground"
    >
      <CircleAlert class="size-3.5 shrink-0" aria-hidden="true" />
      {m.circle_chat_machine_picker_failed()}
    </p>
  {:else if options.length === 0}
    <p class="px-3 pb-4 pt-2 text-center text-[13px] text-muted-foreground">
      {search.current === undefined
        ? m.circle_chat_machine_picker_none()
        : m.circle_chat_machine_picker_empty()}
    </p>
  {/if}
</Command.Root>
