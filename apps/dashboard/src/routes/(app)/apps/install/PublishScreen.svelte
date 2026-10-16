<script lang="ts">
  import type { PublishProblem, PublishView } from "./publishTypes";
  import type { ConfigIssue, ConfigObject, ConsentPending, ConsentWorkspace } from "./types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import PlugZap from "@lucide/svelte/icons/plug-zap";
  import SearchX from "@lucide/svelte/icons/search-x";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import ConsentNotice from "./ConsentNotice.svelte";
  import ConsentSkeleton from "./ConsentSkeleton.svelte";
  import PublishReview from "./PublishReview.svelte";
  import WorkspacePicker from "./WorkspacePicker.svelte";

  interface Props {
    view: PublishView;
    workspace: ConsentWorkspace | undefined;
    workspaces: ReadonlyArray<ConsentWorkspace>;
    switchingWorkspace?: boolean;
    pending?: ConsentPending;
    serverIssues?: ReadonlyArray<ConfigIssue>;
    problem?: PublishProblem;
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
    pending,
    serverIssues = [],
    problem,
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
      disabled={pending !== undefined}
      onswitch={onswitchworkspace}
    />
  {/if}
{/snippet}

{#if view._tag === "ready" && workspace}
  {#key view.request.requestId}
    <PublishReview
      request={view.request}
      {workspace}
      {pending}
      {serverIssues}
      {problem}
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
      title={m.apps_install_publish_not_found_title()}
      body={m.apps_install_publish_not_found_body()}
    >
      <Button href={resolve("/")} variant="outline">{m.apps_install_back_home()}</Button>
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
      <Button href={resolve("/")} variant="outline">{m.apps_install_back_home()}</Button>
    </ConsentNotice>
    {@render picker()}
  </div>
{:else}
  <ConsentSkeleton />
{/if}
