<script lang="ts">
  import type { ChatImportActions } from "$lib/components/chatImport/chatImportActions.svelte";
  import type { JoinLinkView } from "./types";
  import Copy from "@lucide/svelte/icons/copy";
  import Link2 from "@lucide/svelte/icons/link-2";
  import Link2Off from "@lucide/svelte/icons/link-2-off";
  import UserPlus from "@lucide/svelte/icons/user-plus";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, copyTextToClipboard } from "@reintersect/ui";
  import { toast } from "svelte-sonner";
  import AddPeopleDialog from "./AddPeopleDialog.svelte";
  import ImportsPanel from "./ImportsPanel.svelte";
  import { formatImportDate } from "./importsView";

  interface Props {
    link: JoinLinkView;
    actions: ChatImportActions;
  }

  const { link, actions }: Props = $props();

  const BUTTON_CLASS = "h-8 gap-1.5 rounded-md px-3 text-[13px]";

  let addOpen = $state(false);

  const disabledAt = $derived(link.disabledAt);
  const toggling = $derived(actions.isDiscordPending("updateDiscordJoinLink"));
  const adding = $derived(actions.isDiscordPending("allowDiscordPeople"));
  const joined = $derived(
    link.joinedCount > 0
      ? m.settings_imports_join_joined({ count: link.joinedCount })
      : m.settings_imports_join_nobody_joined(),
  );

  const copyLink = () =>
    void copyTextToClipboard(link.url).then(
      () => toast.success(m.common_status_link_copied()),
      () => toast.error(m.common_feedback_couldnt_copy_link()),
    );

  const setEnabled = (enabled: boolean) =>
    actions.updateDiscordJoinLink({ importId: link.importId, enabled });
</script>

<ImportsPanel
  id="settings-imports-join-link"
  title={m.settings_imports_join_heading()}
  description={m.settings_imports_join_description()}
>
  <div class="flex flex-col divide-y divide-border/70">
    <div class="flex items-center gap-3 px-4 py-3.5 sm:px-5">
      {#if disabledAt === null}
        <Link2 class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      {:else}
        <Link2Off class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      {/if}

      <div class="flex min-w-0 flex-1 flex-col">
        <p
          class={cn(
            "select-all truncate text-[13px] font-medium leading-5",
            disabledAt !== null &&
              "text-muted-foreground line-through decoration-muted-foreground/50",
          )}
          title={link.url}
        >
          {link.displayUrl}
        </p>
        <p class="text-[12px] leading-5 text-muted-foreground tabular-nums">{joined}</p>
        {#if disabledAt !== null}
          <p class="text-pretty text-[12px] leading-5 text-muted-foreground">
            {m.settings_imports_join_off({ date: formatImportDate(disabledAt) })}
          </p>
        {/if}
      </div>

      {#if disabledAt === null}
        <Button variant="outline" size="sm" class="{BUTTON_CLASS} shrink-0" onclick={copyLink}>
          <Copy class="size-3.5" aria-hidden="true" />
          {m.common_actions_copy_link()}
        </Button>
      {/if}
    </div>

    <div class="flex flex-wrap items-center gap-2 px-4 py-3 sm:px-5">
      {#if disabledAt !== null}
        <Button
          variant="outline"
          size="sm"
          class={BUTTON_CLASS}
          disabled={toggling}
          aria-busy={toggling}
          onclick={() => setEnabled(true)}
        >
          <Link2 class="size-3.5" aria-hidden="true" />
          {m.settings_imports_join_turn_on()}
        </Button>
      {/if}

      <Button
        variant="outline"
        size="sm"
        class={BUTTON_CLASS}
        disabled={adding}
        aria-busy={adding}
        onclick={() => (addOpen = true)}
      >
        <UserPlus class="size-3.5" aria-hidden="true" />
        {m.settings_imports_join_add_people()}
      </Button>

      {#if disabledAt === null}
        <Button
          variant="ghost"
          size="sm"
          class="{BUTTON_CLASS} text-muted-foreground"
          disabled={toggling}
          aria-busy={toggling}
          onclick={() => setEnabled(false)}
        >
          {m.settings_imports_join_turn_off()}
        </Button>
      {/if}
    </div>
  </div>
</ImportsPanel>

<AddPeopleDialog
  bind:open={addOpen}
  importId={link.importId}
  serverName={link.serverName}
  {actions}
/>
