<script lang="ts">
  import { OrgAvatarWrapper } from "$lib/components";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    workspace: {
      id: string;
      name: string;
      logo: string | null;
      memberCount: number;
    };
  }

  const { workspace }: Props = $props();

  const memberLine = $derived(
    workspace.memberCount === 1
      ? "1 person is already here."
      : `${workspace.memberCount} people are already here.`,
  );
</script>

<div
  class="flex items-center gap-3 rounded-md border border-border/70 bg-muted/30 px-3 py-2 text-sm"
>
  <OrgAvatarWrapper
    src={wrapApollo(workspace.logo)}
    name={workspace.name}
    orgId={workspace.id}
    class="size-8 shrink-0"
    fallbackClass="text-xs"
  />

  <div class="flex flex-col gap-0.5">
    <p>You'll join {workspace.name} once you're in.</p>
    <p class="text-xs text-muted-foreground">{memberLine}</p>
  </div>
</div>
