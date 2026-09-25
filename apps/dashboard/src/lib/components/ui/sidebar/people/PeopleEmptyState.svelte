<script lang="ts">
  import Sticker from "@lucide/svelte/icons/sticker";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { goto } from "$app/navigation";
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
    class="mx-2 flex flex-col items-center justify-center gap-2 rounded-md border p-4 py-8 text-muted-foreground"
    {...testIdProps("peopleEmptyState")}
  >
    <Sticker />
    <p class="text-center text-xs">
      {m.sidebar_people_empty_admin()}
    </p>
    <Button
      class="h-fit w-fit px-4 py-2"
      variant="secondary"
      onclick={() =>
        goto(resolve("/settings/workspace/invites?invite=true"), {
          state: {
            settingsReturnMeToUrl: page.url.pathname,
          },
        })}
      >{m.sidebar_people_invite_your_team()}</Button
    >
  </div>
{:else}
  <div
    class="mx-2 flex flex-col items-center justify-center gap-2 rounded-md border p-4 py-8 text-muted-foreground"
    {...testIdProps("peopleEmptyState")}
  >
    <Sticker />
    <p class="text-center text-xs">
      {m.sidebar_people_empty_member()}
    </p>
  </div>
{/if}
