<script lang="ts">
  import type { ConsentWorkspace } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Label, Select } from "@reintersect/ui";
  import OrgAvatarWrapper from "@reintersect/ui/components/OrgAvatarWrapper";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    workspaces: ReadonlyArray<ConsentWorkspace>;
    currentId: string;
    switching?: boolean;
    disabled?: boolean;
    onswitch: (workspaceId: string) => void;
  }

  const { workspaces, currentId, switching = false, disabled = false, onswitch }: Props = $props();

  const triggerId = $props.id();
  const current = $derived(workspaces.find(({ id }) => id === currentId));

  const choose = (workspaceId: string) => {
    if (workspaceId !== currentId) onswitch(workspaceId);
  };
</script>

{#snippet tile(workspace: ConsentWorkspace)}
  <OrgAvatarWrapper
    src={wrapApollo(workspace.logo)}
    srcset={buildAvatarSrcset({
      image: workspace.logo,
      imageTransformedAt: workspace.imageTransformedAt,
    })}
    sizes="24px"
    name={workspace.name}
    orgId={workspace.id}
    class="size-6"
    fallbackClass="text-[10px]"
  />
{/snippet}

{#if workspaces.length > 1}
  <div class="flex flex-col gap-2">
    <Label for={triggerId} class="text-[13px] text-muted-foreground">
      {m.apps_install_workspace_label()}
    </Label>
    <Select.Root
      type="single"
      value={currentId}
      onValueChange={choose}
      disabled={disabled || switching}
    >
      <Select.Trigger id={triggerId} class="h-11 max-w-sm" aria-busy={switching}>
        {#if current}
          <div class="flex min-w-0 items-center gap-2">
            {@render tile(current)}
            <span class="truncate">{current.name}</span>
          </div>
        {/if}
        {#if switching}
          <LoaderCircle class="ml-auto mr-2 size-4 animate-spin text-muted-foreground" />
        {/if}
      </Select.Trigger>
      <Select.Content>
        {#each workspaces as workspace (workspace.id)}
          <Select.Item value={workspace.id} label={workspace.name}>
            {@render tile(workspace)}
            <span class="truncate">{workspace.name}</span>
          </Select.Item>
        {/each}
      </Select.Content>
    </Select.Root>
  </div>
{/if}
