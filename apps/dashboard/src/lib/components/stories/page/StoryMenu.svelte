<script lang="ts">
  import type { PublicLinkEntry } from "@reintersect/effect/publicLinks";
  import type { StoryPhase } from "@reintersect/effect/schema";
  import CheckIcon from "@lucide/svelte/icons/check";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import Globe from "@lucide/svelte/icons/globe";
  import Link from "@lucide/svelte/icons/link";
  import Merge from "@lucide/svelte/icons/merge";
  import NotebookPen from "@lucide/svelte/icons/notebook-pen";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import { m } from "@reintersect/copy/messages";
  import { STORY_PHASES } from "@reintersect/effect/schema";
  import {
    AlertDialog,
    buttonVariants,
    cn,
    copyTextToClipboard,
    DropdownContextMenu,
  } from "@reintersect/ui";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import { mutators } from "@reintersect/zero";
  import { STORY_UPDATE_REQUEST_COOLDOWN } from "@reintersect/zero/mutations";
  import { Duration } from "effect";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import StoryGuidanceSheet from "$lib/components/stories/guidance/StoryGuidanceSheet.svelte";
  import { storyPath } from "$lib/components/stories/storiesPage";
  import { STORY_MENU_TRIGGER_CLASS } from "$lib/components/stories/storyMenuTrigger";
  import { useZeroMutation } from "$lib/components/zero";
  import { useStorySetPhase } from "./storySetPhase.svelte";

  interface Props {
    storyId: string;
    phase: StoryPhase;
    waitingOnMemberIds: ReadonlyArray<string>;
    updateRequestedAt: number | null;
    onmerge: () => void;
    onshare?: (entry: PublicLinkEntry) => void;
  }

  const { storyId, phase, waitingOnMemberIds, updateRequestedAt, onmerge, onshare }: Props =
    $props();

  let confirmOpen = $state(false);
  let guidanceOpen = $state(false);
  let cooling = $state(false);

  const requestUpdate = useZeroMutation(() => ({
    mutator: mutators.stories.requestUpdate,
    errorMessage: m.stories_page_update_failed(),
  }));
  const dismiss = useZeroMutation(() => ({
    mutator: mutators.stories.dismiss,
    errorMessage: m.stories_dismiss_failed(),
    onSuccess: () => goto(resolve("/(app)/stories")),
  }));
  const storyPhase = useStorySetPhase();

  const cooldownEndsAt = $derived(
    updateRequestedAt === null
      ? 0
      : updateRequestedAt + Duration.toMillis(STORY_UPDATE_REQUEST_COOLDOWN),
  );

  $effect(() => {
    const remaining = cooldownEndsAt - Date.now();

    cooling = remaining > 0;
    if (remaining <= 0) return;

    const timer = setTimeout(() => {
      cooling = false;
    }, remaining);

    return () => clearTimeout(timer);
  });

  const copyLink = async () => {
    try {
      await copyTextToClipboard(new URL(storyPath(storyId), window.location.origin).toString());
    } catch {
      toast.error(m.common_feedback_couldnt_copy_link());
    }
  };
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Button>
    {#snippet child({ props })}
      <button
        {...props}
        type="button"
        class={STORY_MENU_TRIGGER_CLASS}
        aria-label={m.stories_row_actions()}
        data-story-menu=""
      >
        <Ellipsis class="size-4" />
      </button>
    {/snippet}
  </DropdownContextMenu.Button>
  <DropdownContextMenu.Content dropdownAlign="end" mobileAccessibleLabel={m.stories_row_actions()}>
    <DropdownContextMenu.Item
      disabled={cooling || requestUpdate.isPending}
      onSelect={() => void requestUpdate.mutate({ storyId })}
    >
      <RefreshCw class="mr-2 size-4" />
      <span>{cooling ? m.stories_page_update_requested() : m.stories_page_update_now()}</span>
    </DropdownContextMenu.Item>

    <DropdownContextMenu.Item onSelect={() => void copyLink()}>
      <Link class="mr-2 size-4" />
      <span>{m.common_actions_copy_link()}</span>
    </DropdownContextMenu.Item>

    {#if onshare}
      <DropdownContextMenu.Item deferSelectUntilClosed onSelect={() => onshare("story_menu")}>
        <Globe class="mr-2 size-4" />
        <span>{m.public_links_menu_share()}</span>
      </DropdownContextMenu.Item>
    {/if}

    <DropdownContextMenu.Item deferSelectUntilClosed onSelect={() => (guidanceOpen = true)}>
      <NotebookPen class="mr-2 size-4" />
      <span>{m.stories_page_guidance()}</span>
    </DropdownContextMenu.Item>

    <DropdownContextMenu.Item deferSelectUntilClosed onSelect={onmerge}>
      <Merge class="mr-2 size-4" />
      <span>{m.stories_page_merge_into()}</span>
    </DropdownContextMenu.Item>

    <DropdownContextMenu.Sub mobileTitle={m.circle_chat_machine_set_status()}>
      <DropdownContextMenu.SubTrigger data-story-set-status="">
        <PhaseGlyph {phase} class="mr-2 size-4" />
        <span>{m.circle_chat_machine_set_status()}</span>
      </DropdownContextMenu.SubTrigger>
      <DropdownContextMenu.SubContent class="min-w-48">
        <DropdownContextMenu.RadioGroup value={phase}>
          {#each STORY_PHASES as option (option)}
            <DropdownContextMenu.RadioItem
              value={option}
              class="gap-2"
              onSelect={() => storyPhase.set({ id: storyId, phase, waitingOnMemberIds }, option)}
              data-story-phase-option={option}
            >
              {#snippet children({ checked })}
                <PhaseGlyph phase={option} />
                <span class="min-w-0 flex-1 truncate">
                  {m.circle_chat_status_phase({ phase: option })}
                </span>
                <CheckIcon class={cn("size-4 shrink-0", !checked && "text-transparent")} />
              {/snippet}
            </DropdownContextMenu.RadioItem>
          {/each}
        </DropdownContextMenu.RadioGroup>
      </DropdownContextMenu.SubContent>
    </DropdownContextMenu.Sub>

    <DropdownContextMenu.Separator />

    <DropdownContextMenu.Item
      destructive
      deferSelectUntilClosed
      onSelect={() => (confirmOpen = true)}
    >
      <EyeOff class="mr-2 size-4" />
      <span>{m.stories_row_dismiss()}</span>
    </DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>

<StoryGuidanceSheet bind:open={guidanceOpen} {storyId} />

<AlertDialog.Root bind:open={confirmOpen}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.stories_page_dismiss_title()}</AlertDialog.Title>
      <AlertDialog.Description>{m.stories_page_dismiss_body()}</AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>{m.common_actions_cancel()}</AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        onclick={() => void dismiss.mutate({ storyId })}
      >
        {m.stories_row_dismiss()}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
