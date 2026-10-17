<script lang="ts">
  import type {
    AppInstallKind,
    ConfigIssue,
    ConfigObject,
    ConsentPending,
    ConsentWorkspace,
    InstallView,
  } from "./types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import PackageX from "@lucide/svelte/icons/package-x";
  import PlugZap from "@lucide/svelte/icons/plug-zap";
  import Unlink from "@lucide/svelte/icons/unlink";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import ConsentNotice from "./ConsentNotice.svelte";
  import ConsentSkeleton from "./ConsentSkeleton.svelte";
  import InstallConsent from "./InstallConsent.svelte";
  import { INVALID_LINK_LINES, NOT_INSTALLABLE_LINES } from "./installCopy";
  import WorkspacePicker from "./WorkspacePicker.svelte";

  interface Props {
    view: InstallView;
    workspace: ConsentWorkspace | undefined;
    workspaces: ReadonlyArray<ConsentWorkspace>;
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
      returnNote={m.apps_install_return_note({ origin: view.request.redirectOrigin })}
      backLabel={m.apps_install_go_back({ origin: view.request.redirectOrigin })}
      askAdminBody={m.apps_install_ask_admin_body({
        app: view.request.app.name,
        workspace: workspace.name,
      })}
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
{:else if view._tag === "invalid"}
  <ConsentNotice
    icon={Unlink}
    tone="warning"
    title={m.apps_install_invalid_title()}
    body={INVALID_LINK_LINES[view.problem]()}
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
      {#if view.origin}
        <Button variant="outline" disabled={pending !== undefined} onclick={ondecline}>
          {m.apps_install_go_back({ origin: view.origin })}
        </Button>
      {:else}
        {@render home()}
      {/if}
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
{:else if view._tag === "leaving"}
  <section class="flex flex-col items-start gap-4" aria-live="polite">
    <p class="flex items-center gap-2 text-sm text-muted-foreground">
      <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
      {m.apps_install_leaving({ origin: view.origin })}
    </p>
    {@render home()}
  </section>
{:else}
  <ConsentSkeleton />
{/if}
