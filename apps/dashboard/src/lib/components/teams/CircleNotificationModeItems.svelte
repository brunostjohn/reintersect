<script lang="ts">
  import type { TeamNotificationMode } from "@reintersect/zero/mutations";
  import Check from "@lucide/svelte/icons/check";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZero } from "$lib/components/zero";
  import { standardErrorHandler } from "$lib/utils";

  interface Props {
    notificationMode: TeamNotificationMode | null | undefined;
    teamSlug: string;
  }

  const { notificationMode, teamSlug }: Props = $props();

  const z = useZero();

  let isPending = $state(false);

  const selectedMode = $derived<TeamNotificationMode>(
    notificationMode === "all" ? "all" : "relevant",
  );

  const setMode = async (newMode: TeamNotificationMode) => {
    if (isPending || newMode === selectedMode) return;

    try {
      isPending = true;

      const { client, server } = z.mutate(
        mutators.teamMember.setNotificationMode({ teamSlug, notificationMode: newMode }),
      );
      void server.then(
        (result) => {
          if (result.type === "error") {
            standardErrorHandler("Failed to update circle notifications", result.error);
          }
        },
        (error) => standardErrorHandler("Failed to update circle notifications", error),
      );

      await client.catch(() => undefined);
    } finally {
      isPending = false;
    }
  };
</script>

<DropdownContextMenu.RadioGroup value={selectedMode}>
  <DropdownContextMenu.RadioItem
    value="all"
    closeOnSelect={false}
    disabled={notificationMode === undefined || isPending}
    textValue="All activity"
    onSelect={() => void setMode("all")}
  >
    {#snippet children({ checked })}
      <span class="grid w-full grid-cols-[minmax(0,1fr)_14px] items-start gap-2">
        <span class="min-w-0">
          <span class="block">All activity</span>
          <span class="block text-[11px] leading-[1.4] text-muted-foreground">
            Every post and reply
          </span>
        </span>
        {#if checked}
          <Check class="mt-[3px] size-3.5" />
        {/if}
      </span>
    {/snippet}
  </DropdownContextMenu.RadioItem>

  <DropdownContextMenu.RadioItem
    value="relevant"
    closeOnSelect={false}
    disabled={notificationMode === undefined || isPending}
    textValue="Relevant activity"
    onSelect={() => void setMode("relevant")}
  >
    {#snippet children({ checked })}
      <span class="grid w-full grid-cols-[minmax(0,1fr)_14px] items-start gap-2">
        <span class="min-w-0">
          <span class="block">Relevant activity</span>
          <span class="block text-[11px] leading-[1.4] text-muted-foreground">
            Mentions and posts you follow
          </span>
        </span>
        {#if checked}
          <Check class="mt-[3px] size-3.5" />
        {/if}
      </span>
    {/snippet}
  </DropdownContextMenu.RadioItem>
</DropdownContextMenu.RadioGroup>
