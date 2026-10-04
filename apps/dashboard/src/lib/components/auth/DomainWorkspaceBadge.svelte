<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import OrgAvatarWrapper from "@reintersect/ui/components/OrgAvatarWrapper";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    workspace: {
      id: string;
      name: string;
      logo: string | null;
      imageTransformedAt: number | null;
      memberCount: number;
    };
  }

  const { workspace }: Props = $props();

  const memberLine = $derived(m.auth_workspace_member_count({ count: workspace.memberCount }));
</script>

<div
  class="flex items-center gap-3 rounded-md border border-border/70 bg-muted/30 px-3 py-2 text-sm"
>
  <OrgAvatarWrapper
    src={wrapApollo(workspace.logo)}
    srcset={buildAvatarSrcset({
      image: workspace.logo,
      imageTransformedAt: workspace.imageTransformedAt,
    })}
    sizes="32px"
    name={workspace.name}
    orgId={workspace.id}
    class="size-8 shrink-0"
    fallbackClass="text-xs"
  />

  <div class="flex flex-col gap-0.5">
    <p>{m.auth_domain_workspace_join_notice({ workspaceName: workspace.name })}</p>
    <p class="text-xs text-muted-foreground">{memberLine}</p>
  </div>
</div>
