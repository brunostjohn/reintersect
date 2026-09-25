<script lang="ts">
  import type { TeamNotificationMode } from "@reintersect/zero/mutations";
  import Check from "@lucide/svelte/icons/check";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { CIRCLE_NOTIFICATION_MODES } from "$lib/components/teams/circleNotificationCopy";
  import { useZeroMutation } from "$lib/components/zero";

  interface Props {
    notificationMode: TeamNotificationMode | undefined;
    teamSlug: string;
  }

  const { notificationMode, teamSlug }: Props = $props();

  const selectedMode = $derived<TeamNotificationMode>(
    notificationMode === "all" ? "all" : "relevant",
  );
  const updateNotificationMode = useZeroMutation(() => ({
    errorMessage: m.circles_notifications_update_failed(),
    mutator: mutators.teamMember.setNotificationMode,
  }));

  const setMode = (newMode: TeamNotificationMode) => {
    if (newMode === selectedMode) return;

    void updateNotificationMode.mutate({ teamSlug, notificationMode: newMode });
  };
</script>

<DropdownContextMenu.RadioGroup value={selectedMode}>
  {#each CIRCLE_NOTIFICATION_MODES as mode (mode.value)}
    <DropdownContextMenu.RadioItem
      value={mode.value}
      disabled={notificationMode === undefined || updateNotificationMode.isPending}
      textValue={mode.title}
      onSelect={() => void setMode(mode.value)}
    >
      {#snippet children({ checked })}
        <span class="grid w-full grid-cols-[minmax(0,1fr)_14px] items-start gap-2">
          <span class="min-w-0">
            <span class="block">{mode.title}</span>
            <span class="block text-sm leading-[1.4] md:text-[11px] text-muted-foreground">
              {mode.description}
            </span>
          </span>
          {#if checked}
            <Check class="mt-[3px] size-3.5" />
          {/if}
        </span>
      {/snippet}
    </DropdownContextMenu.RadioItem>
  {/each}
</DropdownContextMenu.RadioGroup>
