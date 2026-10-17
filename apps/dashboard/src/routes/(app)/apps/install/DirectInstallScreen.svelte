<script lang="ts">
  import type {
    AppInstallKind,
    ConfigIssue,
    ConfigObject,
    ConsentPending,
    ConsentWorkspace,
    DirectInstallView,
  } from "./types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import PackageX from "@lucide/svelte/icons/package-x";
  import PlugZap from "@lucide/svelte/icons/plug-zap";
  import Unlink from "@lucide/svelte/icons/unlink";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import ConsentNotice from "./ConsentNotice.svelte";
  import ConsentSkeleton from "./ConsentSkeleton.svelte";
  import InstallConsent from "./InstallConsent.svelte";
  import { NOT_INSTALLABLE_LINES } from "./installCopy";
  import WorkspacePicker from "./WorkspacePicker.svelte";

  interface Props {
    view: DirectInstallView;
    workspace: ConsentWorkspace | undefined;
    workspaces: ReadonlyArray<ConsentWorkspace>;
    backLabel: string;
    switchingWorkspace?: boolean;
    pending?: ConsentPending;
    serverIssues?: ReadonlyArray<ConfigIssue>;
    onswitchworkspace: (workspaceId: string) => void;
    onkindchange: (kind: AppInstallKind) => void;
    onapprove: (config: ConfigObject) => void;
    ondecline: () => void;
    onretry: () => void;
  }

  const {
    view,
    workspace,
    workspaces,
    backLabel,
    switchingWorkspace = false,
    pending,
    serverIssues = [],
    onswitchworkspace,
    onkindchange,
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
      disabled={pending !== undefined}
      onswitch={onswitchworkspace}
    />
  {/if}
{/snippet}

{#snippet home()}
  <Button href={resolve("/")} variant="outline">{m.apps_install_back_home()}</Button>
{/snippet}

{#if view._tag === "ready" && workspace}
  {#key `${view.request.version.id}:${view.request.kind}`}
    <InstallConsent
      request={view.request}
      {workspace}
      {pending}
      {serverIssues}
      {backLabel}
      askAdminBody={m.apps_install_direct_ask_admin_body({ workspace: workspace.name })}
      {picker}
      {onkindchange}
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
  <ConsentNotice
    icon={Unlink}
    tone="warning"
    title={m.apps_install_invalid_title()}
    body={m.apps_install_invalid_unknown_client()}
  >
    {@render home()}
  </ConsentNotice>
{:else if view._tag === "notInstallable"}
  <div class="flex flex-col gap-8">
    <ConsentNotice
      icon={PackageX}
      title={m.apps_install_not_installable_title()}
      body={NOT_INSTALLABLE_LINES[view.reason]()}
    >
      {@render home()}
    </ConsentNotice>
    {@render picker()}
  </div>
{:else if view._tag === "unavailable"}
  <div class="flex flex-col gap-8">
    <ConsentNotice
      icon={PlugZap}
      title={m.apps_install_unavailable_title()}
      body={m.apps_install_unavailable_body()}
    >
      {@render home()}
    </ConsentNotice>
    {@render picker()}
  </div>
{:else}
  <ConsentSkeleton />
{/if}
