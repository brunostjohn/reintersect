<script lang="ts">
  import type { Snippet } from "svelte";
  import ImagePlus from "@lucide/svelte/icons/image-plus";
  import Plus from "@lucide/svelte/icons/plus";
  import X from "@lucide/svelte/icons/x";
  import { REINTERSECT_APP_ICON_MAX_BYTES } from "@reintersect/api/apps";
  import { m } from "@reintersect/copy/messages";
  import {
    isRasterImageMimeType,
    RASTER_IMAGE_MIME_TYPES,
  } from "@reintersect/effect/imageVariants";
  import { cn, ImageCropper } from "@reintersect/ui";
  import { AppLogo } from "$lib/components/apps";
  import { acceptDrag } from "$lib/dnd/dropRule";

  interface Props {
    name: string;
    icon?: Blob | null;
    disabled: boolean;
    children: Snippet;
  }

  let { name, icon = $bindable(null), disabled, children }: Props = $props();

  const NEW_APP_ID = "new-app";
  const ICON_OUTPUT_SIZE = 512;
  const ACCEPTED_TYPES = RASTER_IMAGE_MIME_TYPES.join(",");
  const ISSUE_ID = "create-app-icon-issue";

  let issue = $state<string | null>(null);
  let dragging = $state(false);
  let fileInput = $state<HTMLInputElement | null>(null);
  let cropper = $state<ReturnType<typeof ImageCropper.Root>>();

  const previewUrl = $derived(icon ? URL.createObjectURL(icon) : undefined);

  $effect(() => {
    const url = previewUrl;
    if (url === undefined) return;

    return () => URL.revokeObjectURL(url);
  });

  const pick = (file: File) => {
    issue = isRasterImageMimeType(file.type) ? null : m.apps_icon_unsupported_type();

    if (issue === null) cropper?.upload(file);
  };

  const handleCropped = (image: Blob) => {
    issue = image.size > REINTERSECT_APP_ICON_MAX_BYTES ? m.apps_icon_too_large() : null;

    if (issue === null) icon = image;
  };

  const handleChange = (event: Event & { currentTarget: HTMLInputElement }) => {
    const file = event.currentTarget.files?.[0];
    if (file) pick(file);

    event.currentTarget.value = "";
  };

  const handleDragOver = (event: DragEvent) => {
    if (!disabled && acceptDrag(event, "files")) dragging = true;
  };

  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    dragging = false;

    const file = event.dataTransfer?.files[0];
    if (file && !disabled) pick(file);
  };
</script>

<div class="space-y-2">
  <div class="flex items-start gap-4">
    <div class="relative mt-1 size-[4.25rem] shrink-0">
      <button
        type="button"
        class={cn(
          "group/icon relative block size-full rounded-[20%] outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed",
          dragging && "ring-2 ring-ring ring-offset-2 ring-offset-background",
        )}
        aria-label={icon ? m.apps_create_icon_change() : m.apps_create_icon_add()}
        aria-describedby={issue ? ISSUE_ID : undefined}
        {disabled}
        onclick={() => fileInput?.click()}
        ondragover={handleDragOver}
        ondragleave={() => (dragging = false)}
        ondrop={handleDrop}
      >
        <span class="pointer-events-none relative block size-full">
          <AppLogo
            appId={NEW_APP_ID}
            {name}
            previewSrc={previewUrl}
            neutral
            size="hero"
            class="size-full"
          />
          <span
            class={cn(
              "absolute inset-0 flex items-center justify-center rounded-[20%] bg-black/45 text-white opacity-0 transition-opacity duration-150 group-focus-visible/icon:opacity-100 group-disabled/icon:invisible [@media(hover:hover)]:group-hover/icon:opacity-100",
              dragging && "opacity-100",
            )}
            aria-hidden="true"
          >
            <ImagePlus class="size-5" strokeWidth={1.75} />
          </span>
          {#if !icon}
            <span
              class="absolute bottom-1 right-1 flex size-5 items-center justify-center rounded-full bg-foreground text-background ring-2 ring-background"
              aria-hidden="true"
            >
              <Plus class="size-3" strokeWidth={2.5} />
            </span>
          {/if}
        </span>
      </button>
      {#if icon}
        <button
          type="button"
          class="absolute right-1 top-1 flex size-5 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm outline-none transition-colors after:absolute after:-inset-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
          aria-label={m.apps_create_icon_remove()}
          {disabled}
          onclick={() => (icon = null)}
        >
          <X class="size-3" strokeWidth={2.25} />
        </button>
      {/if}
      <input
        bind:this={fileInput}
        type="file"
        accept={ACCEPTED_TYPES}
        hidden
        onchange={handleChange}
      >
      <ImageCropper.Root
        bind:this={cropper}
        onCropped={handleCropped}
        maxOutputSize={ICON_OUTPUT_SIZE}
      >
        <ImageCropper.Dialog>
          <ImageCropper.Cropper cropShape="rect" />
          <ImageCropper.Controls>
            <ImageCropper.Crop />
            <ImageCropper.Cancel />
          </ImageCropper.Controls>
        </ImageCropper.Dialog>
      </ImageCropper.Root>
    </div>
    {@render children()}
  </div>
  {#if issue}
    <p id={ISSUE_ID} class="text-[13px] text-destructive" role="alert">{issue}</p>
  {/if}
</div>
