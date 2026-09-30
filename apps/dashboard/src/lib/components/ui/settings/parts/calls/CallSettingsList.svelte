<script lang="ts">
  import type { WorkspaceCallSetting } from "@reintersect/zero/mutations";
  import type { CallSettingsView } from "./types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton, Switch } from "@reintersect/ui";

  interface Props {
    view: CallSettingsView;
    isPending: (setting: WorkspaceCallSetting) => boolean;
    onChange: (setting: WorkspaceCallSetting, enabled: boolean) => void;
  }

  const { view, isPending, onChange }: Props = $props();

  const rows = [
    {
      setting: "recap_emails",
      label: m.settings_calls_recap_emails_label(),
      description: m.settings_calls_recap_emails_description(),
    },
    {
      setting: "consistency_checks",
      label: m.settings_calls_consistency_label(),
      description: m.settings_calls_consistency_description(),
    },
  ] as const;
</script>

{#if view.status === "loading"}
  <div class="overflow-hidden rounded-xl border border-muted-foreground/20" aria-busy="true">
    {#each rows as row, index (row.setting)}
      {#if index > 0}
        <div class="border-t border-border/70"></div>
      {/if}
      <div class="flex items-center gap-4 px-4 py-4 sm:px-5">
        <div class="min-w-0 flex-1 space-y-2 py-0.5">
          <Skeleton class="h-4 w-44 max-w-full" />
          <Skeleton class="h-3.5 w-80 max-w-full" />
        </div>
        <Skeleton class="h-6 w-11 shrink-0 rounded-full" />
      </div>
    {/each}
  </div>
{:else if view.status === "unavailable"}
  <p class="text-pretty text-[13px] text-muted-foreground">{m.settings_calls_unavailable()}</p>
{:else if view.status === "failed"}
  <div
    class="flex items-center gap-3 rounded-xl border border-muted-foreground/20 px-4 py-4 sm:px-5"
    role="alert"
  >
    <CircleAlert class="size-4 shrink-0 text-destructive" />
    <p class="text-[13px] text-muted-foreground">{m.settings_calls_load_failed()}</p>
  </div>
{:else if view.status === "ready"}
  {@const { settings, editable } = view}
  <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
    {#each rows as row, index (row.setting)}
      {#if index > 0}
        <div class="border-t border-border/70"></div>
      {/if}
      <div class="flex items-center gap-4 px-4 py-4 sm:px-5">
        <label
          for={`workspace-calls-${row.setting}`}
          class={["min-w-0 flex-1 select-none", editable && "cursor-pointer"]}
        >
          <span class="block text-sm font-medium">{row.label}</span>
          <span class="mt-px block text-pretty text-[13px] text-muted-foreground">
            {row.description}
          </span>
        </label>
        <Switch
          id={`workspace-calls-${row.setting}`}
          class="shrink-0"
          checked={settings[row.setting]}
          disabled={!editable || isPending(row.setting)}
          aria-describedby={editable ? undefined : "workspace-calls-read-only"}
          onCheckedChange={(enabled) => onChange(row.setting, enabled)}
        />
      </div>
    {/each}
  </div>

  {#if !editable}
    <p id="workspace-calls-read-only" class="mt-3 px-1 text-[13px] text-muted-foreground">
      {m.settings_calls_read_only()}
    </p>
  {/if}
{/if}
