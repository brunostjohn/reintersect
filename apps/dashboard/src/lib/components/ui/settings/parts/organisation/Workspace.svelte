<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Skeleton, SkeletonContext } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import AutosaveField from "$lib/components/ui/settings/parts/fields/AutosaveField.svelte";
  import SettingsListError from "$lib/components/ui/settings/parts/list/SettingsListError.svelte";
  import { WorkspaceDomainSettings } from "$lib/components/ui/settings/parts/organisation/domain";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import WorkspacePictureRow from "./WorkspacePictureRow.svelte";

  const thisOrgQuery = useZeroQuery(() => queries.orgs.thisOrg());

  let nameFailed = $state(false);

  const updateWorkspace = useZeroMutation(() => ({
    mutator: mutators.org.update,
    errorMessage: m.settings_workspace_profile_update_failed(),
    onMutate: () => {
      nameFailed = false;
    },
    onError: () => {
      nameFailed = true;
    },
    onServerFailure: () => {
      nameFailed = true;
    },
  }));

  const workspace = $derived(thisOrgQuery.current);
</script>

<SettingsPageShell
  title={m.common_labels_general()}
  description={m.settings_workspace_general_description()}
>
  {#if thisOrgQuery.error && !workspace}
    <SettingsListError
      message={m.common_feedback_settings_load_failed()}
      onretry={() => thisOrgQuery.refetch()}
    />
  {:else if !(workspace || thisOrgQuery.notFound)}
    <SkeletonContext group="settings-workspace-general" timeToShowMs={300}>
      <div
        class="mb-10 overflow-hidden rounded-xl border border-muted-foreground/20"
        role="status"
        aria-label={m.common_status_loading()}
        aria-busy="true"
      >
        <div class="flex items-center gap-4 px-4 py-4 @sm:px-5">
          <Skeleton class="size-12 shrink-0 rounded-[20%]" />
          <div class="min-w-0 flex-1 space-y-2">
            <Skeleton class="h-3.5 w-32" />
            <Skeleton class="h-3 w-72 max-w-full" />
          </div>
          <Skeleton class="h-8 w-20 shrink-0 rounded-md" />
        </div>
        <div class="border-t border-border/70 px-4 pt-4 pb-2 @sm:px-5">
          <Skeleton class="h-3.5 w-28" />
          <Skeleton class="mt-1.5 h-9 w-full rounded-md" />
          <span class="block min-h-6 pt-1 text-[13px] leading-5">
            <Skeleton class="inline-block h-3 w-48 align-middle" />
          </span>
        </div>
      </div>
    </SkeletonContext>
  {:else if !workspace}
    <p class="text-[13px] text-muted-foreground" role="status">
      {m.common_feedback_settings_unavailable()}
    </p>
  {:else}
    <div class="@container mb-10 overflow-hidden rounded-xl border border-muted-foreground/20">
      <WorkspacePictureRow {workspace} />
      <div class="border-t border-border/70 px-4 pt-4 pb-2 @sm:px-5">
        <AutosaveField
          id="workspace-name"
          label={m.settings_workspace_profile_name_label()}
          value={workspace.name ?? ""}
          hint={m.settings_workspace_general_name_hint()}
          autocomplete="organization"
          failure={nameFailed ? m.settings_workspace_general_name_save_failed() : undefined}
          validate={(name) =>
            name.length === 0 ? m.settings_workspace_general_name_required() : undefined}
          onsave={(name) => void updateWorkspace.mutate({ name })}
        />
      </div>
    </div>

    <WorkspaceDomainSettings />
  {/if}
</SettingsPageShell>
