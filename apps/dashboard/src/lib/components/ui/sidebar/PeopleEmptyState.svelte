<script lang="ts">
  import { goto } from "$app/navigation";
  import { Button } from "@reintersect/ui";
  import { Sticker } from "@reintersect/ui/icons";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { testIdProps } from "$lib/utils";

  interface Props {
    isAdmin: boolean;
  }

  const { isAdmin }: Props = $props();
</script>

{#if isAdmin}
  <div
    class="text-muted-foreground mx-2 flex flex-col items-center justify-center gap-2 rounded-md border p-4 py-8"
    {...testIdProps("peopleEmptyState")}
  >
    <Sticker />
    <p class="text-center text-xs">
      Your team isn't here yet. Invite them to have someone to talk to.
    </p>
    <Button
      class="h-fit w-fit px-4 py-2"
      variant="secondary"
      onclick={() =>
        goto(resolve("/settings/workspace/members"), {
          state: {
            settingsReturnMeToUrl: page.url.pathname,
          },
        })}>Invite your team</Button
    >
  </div>
{:else}
  <div
    class="text-muted-foreground mx-2 flex flex-col items-center justify-center gap-2 rounded-md border p-4 py-8"
    {...testIdProps("peopleEmptyState")}
  >
    <Sticker />
    <p class="text-center text-xs">
      Your team isn't here yet. Ask an admin to invite them to join you.
    </p>
  </div>
{/if}
