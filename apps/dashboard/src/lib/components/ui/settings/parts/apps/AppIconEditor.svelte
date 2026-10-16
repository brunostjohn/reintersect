<script lang="ts">
  import type { AppDetail } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Upload from "@lucide/svelte/icons/upload";
  import { APP_ICON_MAX_BYTES } from "@reintersect/backend/client";
  import { m } from "@reintersect/copy/messages";
  import { Button, ImageCropper } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { AppLogo } from "$lib/components/apps";
  import { eq } from "$lib/effect";
  import { appsFailureLine } from "./appFailures";
  import { setAppIconImage } from "./appIcon";

  const ICON_OUTPUT_SIZE = 512;

  interface Props {
    app: AppDetail;
  }

  const { app }: Props = $props();

  let tooLarge = $state(false);

  const readOnly = $derived(app.archivedAt !== null);
  const inputId = $derived(`app-icon-${app.id}`);

  const setIcon = createMutation(() => eq.mutationOptions({ mutationFn: setAppIconImage }));

  const failure = $derived.by(() => {
    if (tooLarge) return m.apps_icon_too_large();
    if (setIcon.isError) return appsFailureLine(setIcon.error, m.apps_icon_save_failed());

    return null;
  });

  const upload = (image: Blob) => {
    tooLarge = image.size > APP_ICON_MAX_BYTES;

    if (!tooLarge) setIcon.mutate({ appId: app.id, image });
  };
</script>

<section
  class="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-muted-foreground/20 px-4 py-4"
  aria-labelledby="app-icon-heading"
>
  <AppLogo appId={app.id} name={app.name} iconAssetId={app.iconAssetId} size="hero" />
  <div class="min-w-0 flex-1 basis-48">
    <h2 id="app-icon-heading" class="text-sm font-medium">{m.apps_icon_title()}</h2>
    <p class="mt-px text-[13px] text-muted-foreground">{m.apps_icon_description()}</p>
    {#if failure}
      <p class="mt-1 text-[13px] text-destructive" role="alert">{failure}</p>
    {/if}
  </div>
  {#if !readOnly}
    <div class="flex shrink-0 items-center gap-2">
      {#if app.iconAssetId}
        <Button
          variant="ghost"
          class="h-8 rounded-full px-3 text-[13px]"
          disabled={setIcon.isPending}
          onclick={() => setIcon.mutate({ appId: app.id, image: null })}
        >
          {m.apps_icon_remove()}
        </Button>
      {/if}
      <ImageCropper.Root id={inputId} onCropped={upload} maxOutputSize={ICON_OUTPUT_SIZE}>
        <Button
          variant="outline"
          class="h-8 rounded-full px-3 text-[13px]"
          disabled={setIcon.isPending}
          onclick={() => document.getElementById(inputId)?.click()}
        >
          {#if setIcon.isPending}
            <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
          {:else}
            <Upload class="size-3.5" aria-hidden="true" />
          {/if}
          {app.iconAssetId ? m.apps_icon_replace() : m.apps_icon_upload()}
        </Button>
        <ImageCropper.Dialog>
          <ImageCropper.Cropper cropShape="rect" />
          <ImageCropper.Controls>
            <ImageCropper.Crop />
            <ImageCropper.Cancel />
          </ImageCropper.Controls>
        </ImageCropper.Dialog>
      </ImageCropper.Root>
    </div>
  {/if}
</section>
