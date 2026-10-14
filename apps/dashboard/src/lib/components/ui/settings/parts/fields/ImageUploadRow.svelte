<script lang="ts">
  import type { Snippet } from "svelte";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { buttonVariants, cn, ImageCropper } from "@reintersect/ui";

  interface Props {
    src: string | undefined;
    shape: "round" | "square";
    title: string;
    hint: string;
    changeLabel: string;
    triggerLabel: string;
    uploading: boolean;
    failure?: string;
    preview: Snippet<[src: string]>;
    oncropped: (blob: Blob) => void;
  }

  const {
    src,
    shape,
    title,
    hint,
    changeLabel,
    triggerLabel,
    uploading,
    failure,
    preview,
    oncropped,
  }: Props = $props();

  const radius = $derived(shape === "round" ? "rounded-full" : "rounded-[20%]");
</script>

<ImageCropper.Root {src} onCropped={oncropped} maxOutputSize={512} disabled={uploading}>
  <div class="flex items-center gap-4 px-4 py-4 @sm:px-5">
    <ImageCropper.UploadTrigger
      role="button"
      tabindex={uploading ? -1 : 0}
      aria-disabled={uploading}
      aria-label={triggerLabel}
      class={cn(
        "relative block shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        radius,
      )}
    >
      <ImageCropper.Preview>
        {#snippet child({ src: previewSrc })}
          {@render preview(previewSrc)}
        {/snippet}
      </ImageCropper.Preview>
      {#if uploading}
        <span
          class={cn(
            "absolute inset-0 flex items-center justify-center bg-black/40 text-white",
            radius,
          )}
          aria-hidden="true"
        >
          <LoaderCircle class="size-4 animate-spin" />
        </span>
      {/if}
    </ImageCropper.UploadTrigger>

    <div class="min-w-0 flex-1">
      <p class="text-sm font-medium">{title}</p>
      <p class="mt-px text-pretty text-[13px] text-muted-foreground">{hint}</p>
      {#if failure}
        <p role="alert" class="mt-px text-[13px] text-destructive">{failure}</p>
      {/if}
    </div>

    <ImageCropper.UploadTrigger
      role="button"
      tabindex={uploading ? -1 : 0}
      aria-disabled={uploading}
      class={cn(
        buttonVariants({ variant: "secondary", size: "sm" }),
        "h-8 shrink-0 px-3 text-[13px]",
        uploading && "pointer-events-none opacity-50",
      )}
    >
      {changeLabel}
    </ImageCropper.UploadTrigger>
  </div>

  <ImageCropper.Dialog>
    <ImageCropper.Cropper cropShape={shape === "round" ? "round" : "rect"} />
    <ImageCropper.Controls>
      <ImageCropper.Crop />
      <ImageCropper.Cancel />
    </ImageCropper.Controls>
  </ImageCropper.Dialog>
</ImageCropper.Root>
