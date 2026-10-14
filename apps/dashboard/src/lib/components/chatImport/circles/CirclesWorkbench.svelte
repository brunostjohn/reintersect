<script lang="ts">
  import type { ChatImportMethod, ChatImportProvider } from "$lib/components/chatImport/types";
  import type { CirclesDraft } from "./circlesDraft.svelte";
  import type { ExistingCircle } from "./types";
  import type { WorkbenchStateOptions } from "./workbenchState.svelte";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import { m } from "@reintersect/copy/messages";
  import { cn, DropdownContextMenu, useIsPhone } from "@reintersect/ui";
  import { Array, Option } from "effect";
  import { onDestroy, untrack } from "svelte";
  import BulkBar from "./BulkBar.svelte";
  import ChannelMenuItems from "./ChannelMenuItems.svelte";
  import CircleDetail from "./CircleDetail.svelte";
  import CircleMenuItems from "./CircleMenuItems.svelte";
  import CirclePicker from "./CirclePicker.svelte";
  import ConversationsDetail from "./ConversationsDetail.svelte";
  import { circleDisplayName } from "./circleDraftGroup";
  import { channelMenuKeys, menuAimOf } from "./menuTargets";
  import PrivateThreadsDetail from "./PrivateThreadsDetail.svelte";
  import ReviewDetail from "./ReviewDetail.svelte";
  import SearchResults from "./SearchResults.svelte";
  import StayingDetail from "./StayingDetail.svelte";
  import SuggestionsNotice from "./SuggestionsNotice.svelte";
  import WidenDialog from "./WidenDialog.svelte";
  import WorkbenchHeader from "./WorkbenchHeader.svelte";
  import WorkbenchNav from "./WorkbenchNav.svelte";
  import { provideWorkbench, Workbench } from "./workbench.svelte";
  import { dismissUndoToast } from "./workbenchActions";
  import { viewKey } from "./workbenchView";

  interface Props {
    draft: CirclesDraft;
    provider: ChatImportProvider;
    method?: ChatImportMethod;
    editable: boolean;
    windowDays: number;
    connectNotes?: boolean;
    chat?: boolean;
    existingCircles?: readonly ExistingCircle[];
    initial?: WorkbenchStateOptions;
  }

  const NO_EXISTING_CIRCLES: readonly ExistingCircle[] = [];

  const {
    draft,
    provider,
    method = "oauth",
    editable,
    windowDays,
    connectNotes = false,
    chat = false,
    existingCircles = NO_EXISTING_CIRCLES,
    initial,
  }: Props = $props();

  const workbench = provideWorkbench(
    new Workbench({
      draft: untrack(() => draft),
      provider: () => provider,
      method: () => method,
      editable: () => editable,
      windowDays: () => windowDays,
      connectNotes: () => connectNotes,
      chat: () => chat,
      existingCircles: () => existingCircles,
      initial: untrack(() => initial),
    }),
  );
  const { ui, actions } = workbench;
  const isPhone = useIsPhone();

  const circleOf = (key: string) =>
    Option.getOrUndefined(
      Array.findFirst(draft.overview.circles, (candidate) => candidate.key === key),
    );

  const view = $derived(Option.getOrUndefined(workbench.view));
  const circle = $derived(view?.kind === "circle" ? circleOf(view.key) : undefined);
  const widening = $derived(ui.widening === null ? undefined : circleOf(ui.widening));
  const menuTarget = $derived(ui.menu.target);
  const menuCircle = $derived(menuTarget?.kind === "circle" ? circleOf(menuTarget.key) : undefined);
  const menuLabel = $derived.by(() => {
    if (menuTarget === null) return "";

    return menuTarget.kind === "channel"
      ? m.chat_import_channel_options({ channel: actions.channelName(menuTarget.id) })
      : m.chat_import_circle_options({ circle: actions.circleName(menuTarget.key) });
  });

  const aimMenu = (event: MouseEvent) =>
    Option.match(menuAimOf(event.target), {
      onNone: () => false,
      onSome: (aim) => {
        ui.menu.aim(aim);
        return true;
      },
    });

  const restingArea = (props: Record<string, unknown>) => ({
    ...props,
    tabindex: props["data-state"] === "open" ? -1 : undefined,
  });

  const widen = () => {
    if (widening) actions.widen(widening.key);
  };

  const returnMenuFocus = (event: Event) => {
    event.preventDefault();
    ui.menu.restoreFocus();
  };

  onDestroy(dismissUndoToast);
</script>

{#snippet menuItems()}
  {#if menuTarget?.kind === "channel"}
    <ChannelMenuItems channelId={menuTarget.id} />
  {:else if menuCircle}
    <CircleMenuItems circle={menuCircle} />
  {/if}
{/snippet}

<div class="flex flex-col gap-4">
  <WorkbenchHeader />

  {#if editable}
    <SuggestionsNotice />
  {/if}

  <DropdownContextMenu.Root
    bind:dropdownOpen={() => ui.menu.dropdownOpen, ui.menu.setDropdownOpen}
    bind:contextMenuOpen={() => ui.menu.contextOpen, ui.menu.setContextOpen}
  >
    <DropdownContextMenu.Area disabled={!editable || isPhone.current} shouldOpen={aimMenu}>
      {#snippet child({ props })}
        <div
          {...restingArea(props)}
          class="grid overflow-clip rounded-xl border border-border/70 lg:h-[clamp(26rem,calc(100dvh-31rem),48rem)] lg:grid-cols-[20rem_minmax(0,1fr)]"
          {@attach workbench.page.root}
          {@attach editable && channelMenuKeys(ui.menu)}
        >
          <div
            class={cn(
              "flex min-h-0 flex-col bg-muted/30 lg:border-r lg:border-border/70",
              workbench.drilled && "max-lg:hidden",
            )}
          >
            <WorkbenchNav />

            <BulkBar placement="list" />
          </div>

          <div
            class={cn("flex min-h-0 min-w-0 flex-col", !workbench.drilled && "max-lg:hidden")}
            {@attach ui.focus.pane}
          >
            {#if !ui.searching}
              <div
                class="sticky top-0 z-10 flex h-10 shrink-0 items-center border-b border-border/70 bg-background px-2 lg:hidden"
              >
                <button
                  type="button"
                  class="inline-flex h-8 items-center gap-1 rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onclick={ui.closeDetail}
                >
                  <ArrowLeft class="size-3.5" aria-hidden="true" />
                  {m.common_actions_back()}
                </button>
              </div>
            {/if}

            {#if ui.searching}
              <SearchResults />
            {:else if view}
              {#key viewKey(view)}
                {#if circle}
                  <CircleDetail {circle} />
                {:else if view.kind === "review"}
                  <ReviewDetail />
                {:else if view.kind === "conversations"}
                  <ConversationsDetail />
                {:else if view.kind === "staying"}
                  <StayingDetail />
                {:else if view.kind === "threads"}
                  <PrivateThreadsDetail />
                {/if}
              {/key}
            {/if}
          </div>
        </div>
      {/snippet}
    </DropdownContextMenu.Area>

    {#if editable}
      <DropdownContextMenu.Content
        mobileAccessibleLabel={menuLabel}
        class="min-w-52"
        dropdownCustomAnchor={ui.menu.anchor}
        dropdownAlign="end"
        dropdownSideOffset={4}
        dropdownOnInteractOutside={ui.menu.dismissedBy}
        onCloseAutoFocus={returnMenuFocus}
      >
        {#snippet child({ wrapperProps, props })}
          <div {...wrapperProps}>
            <div {...props} role="menu" aria-label={menuLabel}>{@render menuItems()}</div>
          </div>
        {/snippet}

        {@render menuItems()}
      </DropdownContextMenu.Content>
    {/if}
  </DropdownContextMenu.Root>

  <p class="sr-only" role="status" aria-live="polite">{ui.announcement}</p>

  {#if editable}
    <CirclePicker />

    <WidenDialog
      bind:open={() => ui.widenOpen && widening !== undefined, ui.setWidenOpen}
      circle={widening ? circleDisplayName(widening) : ""}
      channels={widening?.privateSources ?? []}
      note={workbench.copy.widenNote}
      onConfirm={widen}
    />
  {/if}
</div>
