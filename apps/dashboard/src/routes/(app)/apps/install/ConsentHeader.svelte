<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AppConsentApp, ConsentWorkspace } from "./types";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import OrgAvatarWrapper from "@reintersect/ui/components/OrgAvatarWrapper";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { AppLogo } from "$lib/components/apps";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    app: Pick<AppConsentApp, "id" | "name" | "iconAssetId">;
    workspace: ConsentWorkspace;
    title: string;
    children?: Snippet;
  }

  const { app, workspace, title, children }: Props = $props();
</script>

<header class="flex flex-col gap-6">
  <div class="flex items-center gap-2" aria-hidden="true">
    <AppLogo appId={app.id} name={app.name} iconAssetId={app.iconAssetId} size="hero" />
    <div class="flex items-center gap-1 text-muted-foreground/70">
      <span class="h-px w-4 bg-border"></span>
      <ArrowRight class="size-4" />
      <span class="h-px w-4 bg-border"></span>
    </div>
    <OrgAvatarWrapper
      src={wrapApollo(workspace.logo)}
      srcset={buildAvatarSrcset({
        image: workspace.logo,
        imageTransformedAt: workspace.imageTransformedAt,
      })}
      sizes="56px"
      name={workspace.name}
      orgId={workspace.id}
      class="size-14"
      fallbackClass="text-lg"
    />
  </div>
  <div class="flex flex-col gap-2">
    <h1 class="text-balance break-words text-2xl font-semibold leading-tight tracking-tight">
      {title}
    </h1>
    {@render children?.()}
  </div>
</header>
