<script lang="ts">
  import type { ConfigIssue, ConfigObject, ConsentWorkspace, ReconsentView } from "./types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import PackageX from "@lucide/svelte/icons/package-x";
  import PlugZap from "@lucide/svelte/icons/plug-zap";
  import SearchX from "@lucide/svelte/icons/search-x";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import ConsentNotice from "./ConsentNotice.svelte";
  import ConsentSkeleton from "./ConsentSkeleton.svelte";
  import { NOT_INSTALLABLE_LINES } from "./installCopy";
  import ReconsentReview from "./ReconsentReview.svelte";
  import WorkspacePicker from "./WorkspacePicker.svelte";

  interface Props {
    view: ReconsentView;
    workspace: ConsentWorkspace | undefined;
    workspaces: ReadonlyArray<ConsentWorkspace>;
    switchingWorkspace?: boolean;
    approving?: boolean;
    serverIssues?: ReadonlyArray<ConfigIssue>;
    onswitchworkspace: (workspaceId: string) => void;
    onapprove: (config: ConfigObject | undefined) => void;
    ondecline: () => void;
    onretry: () => void;
  }

  const {
    view,
    workspace,
    workspaces,
    switchingWorkspace = false,
    approving = false,
    serverIssues = [],
    onswitchworkspace,
    onapprove,
    ondecline,
    onretry,
  }: Props = $props();
</script>

{#snippet picker()}
  {#if workspace}
    <WorkspacePicker
      {workspaces}
      currentId={workspace.id}
      switching={switchingWorkspace}
      disabled={approving}
      onswitch={onswitchworkspace}
    />
  {/if}
{/snippet}

{#snippet integrations()}
  <Button href={resolve("/(app)/settings/workspace/integrations")} variant="outline">
    {m.apps_install_go_to_integrations()}
  </Button>
{/snippet}

{#if view._tag === "ready" && workspace}
  {#key view.request.version.id}
    <ReconsentReview
      request={view.request}
      {workspace}
      {approving}
      {serverIssues}
      {picker}
      {onapprove}
      {ondecline}
    />
  {/key}
{:else if view._tag === "failed"}
  <ConsentNotice
    icon={CircleAlert}
    title={m.apps_install_load_failed_title()}
    body={m.apps_install_load_failed_body()}
    alert
  >
    <Button variant="outline" onclick={onretry}>{m.common_actions_try_again()}</Button>
  </ConsentNotice>
{:else if view._tag === "notFound"}
  <div class="flex flex-col gap-8">
    <ConsentNotice
      icon={SearchX}
      title={m.apps_install_reconsent_not_found_title()}
      body={m.apps_install_reconsent_not_found_body()}
    >
      {@render integrations()}
    </ConsentNotice>
    {@render picker()}
  </div>
{:else if view._tag === "upToDate"}
  <ConsentNotice
    icon={CircleCheck}
    title={m.apps_install_reconsent_up_to_date_title()}
    body={m.apps_install_reconsent_up_to_date_body()}
  >
    {@render integrations()}
  </ConsentNotice>
{:else if view._tag === "notInstallable"}
  <ConsentNotice
    icon={PackageX}
    title={m.apps_install_not_installable_title()}
    body={NOT_INSTALLABLE_LINES[view.reason]()}
  >
    {@render integrations()}
  </ConsentNotice>
{:else if view._tag === "unavailable"}
  <div class="flex flex-col gap-8">
    <ConsentNotice
      icon={PlugZap}
      title={m.apps_install_unavailable_title()}
      body={m.apps_install_unavailable_body()}
    >
      <Button href={resolve("/")} variant="outline">{m.apps_install_back_home()}</Button>
    </ConsentNotice>
    {@render picker()}
  </div>
{:else}
  <ConsentSkeleton />
{/if}
