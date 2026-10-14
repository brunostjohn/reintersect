<script lang="ts">
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type {
    DmContextPromiseChange,
    DmContextStoryProfile,
    DmContextStoryState,
    DmContextStoryWaiting,
  } from "./dmContextStoryFixtures";
  import type { DmContextToggleState } from "./types";
  import { IsTabletOrBelow } from "@reintersect/ui";
  import { Option, Schema } from "effect";
  import { untrack } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import PanelToggleButton from "$lib/components/agents/panel/PanelToggleButton.svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import DmChat from "$lib/components/dms/DmChat.svelte";
  import DmTopbar from "$lib/components/dms/DmTopbar.svelte";
  import {
    DM_STORY_NOW,
    DM_STORY_PARTNER,
    DM_STORY_VIEWER,
  } from "$lib/components/dms/dmStoryFixtures";
  import { setPresenceContext } from "$lib/presence";
  import DmContextLayout from "./DmContextLayout.svelte";
  import DmContextPanel from "./DmContextPanel.svelte";
  import { DM_CONTEXT_DEFAULT_PERCENT } from "./dmContextOpen.svelte";
  import { dmContextViewFor } from "./dmContextStoryFixtures";

  interface Props {
    panel?: DmContextStoryState;
    waitingOn?: DmContextStoryWaiting;
    profile?: DmContextStoryProfile;
    promiseChange?: DmContextPromiseChange;
    sharedCircles?: number;
    enabled?: boolean;
    startOpen?: boolean;
    failActions?: boolean;
    theme?: StoryTheme;
  }

  const {
    panel = "populated",
    waitingOn = "viewer",
    profile = "none",
    promiseChange,
    sharedCircles,
    enabled = true,
    startOpen = true,
    failActions = false,
    theme,
  }: Props = $props();

  setPresenceContext({ isOnline: () => true, presenceOf: () => "online" });

  const isTabletOrBelow = new IsTabletOrBelow();

  const decodePromiseArgs = Schema.decodeUnknownOption(Schema.Struct({ id: Schema.String }));

  const closedPromiseIds = new SvelteSet<string>();
  const reopenedPromiseIds = new SvelteSet<string>();

  let open = $state(untrack(() => startOpen));
  let size = $state(DM_CONTEXT_DEFAULT_PERCENT);

  const viewFor = $derived(
    dmContextViewFor({
      state: panel,
      waitingOn,
      profile,
      promiseChange,
      sharedCircles,
      closedPromiseIds,
      reopenedPromiseIds,
    }),
  );

  const close = () => {
    open = false;
  };

  const panelToggle: DmContextToggleState = {
    get open() {
      return open;
    },
    toggle: () => {
      open = !open;
    },
  };

  const mutate = ({ mutatorName, args }: StoryZeroMutation) => {
    if (!mutatorName.startsWith("promise.")) return Promise.resolve();
    if (failActions) return Promise.reject(new Error("The promise could not be updated"));

    const changed = mutatorName === "promise.reopen" ? reopenedPromiseIds : closedPromiseIds;
    const decoded = decodePromiseArgs(args);

    if (Option.isSome(decoded)) changed.add(decoded.value.id);

    return Promise.resolve();
  };
</script>

{#snippet header()}
  {#if isTabletOrBelow.current}
    <div class="flex h-12 shrink-0 items-center border-b border-border/70 bg-background px-2">
      <DmTopbar
        partnerId={DM_STORY_PARTNER.id}
        placement="phone"
        context={enabled ? panelToggle : undefined}
      />
    </div>
  {:else}
    <DmTopbar
      partnerId={DM_STORY_PARTNER.id}
      placement="page"
      context={enabled ? panelToggle : undefined}
    />
  {/if}
{/snippet}

<ChatStoryProvider
  viewFor={(queryName, args) => viewFor(queryName, args)}
  {mutate}
  memberId={DM_STORY_VIEWER.id}
  composer
  {theme}
  width="main"
>
  <div
    class="relative flex h-[760px] min-h-0 flex-col overflow-hidden rounded-xl border border-border/70 max-md:h-[85dvh] max-md:rounded-none max-md:border-x-0"
    data-dm-context-story={panel}
  >
    <DmContextLayout {enabled} {open} {size} onsize={(next) => (size = next)} onclose={close}>
      <DmChat partnerId={DM_STORY_PARTNER.id} {header} now={DM_STORY_NOW} />

      {#snippet pane(placement)}
        <DmContextPanel
          partnerId={DM_STORY_PARTNER.id}
          {placement}
          onclose={close}
          now={DM_STORY_NOW}
        />
      {/snippet}
    </DmContextLayout>

    {#if enabled && !isTabletOrBelow.current}
      <div
        data-desktop-titlebar-controls
        class="absolute right-3 top-0 z-30 flex h-12 items-center"
      >
        <PanelToggleButton panel={panelToggle} data-dm-context-toggle="" />
      </div>
    {/if}
  </div>
</ChatStoryProvider>
