<script lang="ts">
  import type { PlaygroundStatus } from "./playgroundData.svelte";
  import Lock from "@lucide/svelte/icons/lock";
  import Terminal from "@lucide/svelte/icons/terminal";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import DevNotice from "./DevNotice.svelte";

  interface Props {
    status: PlaygroundStatus;
    heading?: "h1" | "h2";
  }

  const { status, heading }: Props = $props();
</script>

{#if status === "unavailable"}
  <DevNotice
    icon={Lock}
    title={m.apps_playground_unavailable_title()}
    body={m.apps_playground_unavailable_body()}
    {heading}
  />
{:else if status === "unreadable"}
  <DevNotice
    icon={TriangleAlert}
    title={m.apps_playground_manifest_unreadable_title()}
    body={m.apps_playground_manifest_unreadable_body()}
    devCommand
    {heading}
  />
{:else if status === "failed"}
  <DevNotice
    icon={TriangleAlert}
    title={m.apps_playground_load_failed_title()}
    body={m.apps_playground_load_failed_body()}
    {heading}
  />
{:else if status === "loading"}
  <p class="sr-only" role="status">{m.apps_playground_loading()}</p>
{:else if status === "noInstall"}
  <DevNotice
    icon={Terminal}
    title={m.apps_playground_no_install_title()}
    body={m.apps_playground_no_install_body()}
    devCommand
    {heading}
  />
{/if}
