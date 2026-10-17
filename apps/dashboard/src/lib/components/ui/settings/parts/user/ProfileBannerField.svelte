<script module lang="ts">
  const BANNER_MAX_OUTPUT = 1500;
</script>

<script lang="ts">
  import ImagePlus from "@lucide/svelte/icons/image-plus";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { MEMBER_BANNER_ASPECT } from "@reintersect/effect/schema";
  import { Button, buttonVariants, cn, ImageCropper } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { buildMemberBannerPictureSources } from "$lib/attachments/imageSources";
  import { memberBannerUrl } from "$lib/components/identity/memberProfile";
  import { useZeroMutation } from "$lib/components/zero";
  import { APIClient, eq } from "$lib/effect";
  import { sampleBannerAccent } from "./bannerAccent";

  interface Props {
    bannerImage: string | null;
  }

  const { bannerImage }: Props = $props();

  const uploadBanner = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["updateMemberBanner"],
      mutationFn: Effect.fnUntraced(function* (banner: Blob) {
        const client = yield* APIClient;

        const accent = yield* sampleBannerAccent(banner);
        const payload = new FormData();

        payload.append("banner", new File([banner], "banner.png", { type: banner.type }));
        payload.append("accent", accent);

        return yield* client.Members.updateMemberBanner({ payload, withResponse: true });
      }),
    }),
  );
  const clearBanner = useZeroMutation(() => ({
    mutator: mutators.memberProfile.clearBanner,
    errorMessage: m.member_profile_banner_remove_failed(),
  }));

  let failedPreview = $state<string | null>(null);
  let failedVariant = $state<string | null>(null);
  let previewWidth = $state(0);

  const uploading = $derived(uploadBanner.isPending);
  const currentSrc = $derived(
    bannerImage && failedPreview !== bannerImage ? (memberBannerUrl(bannerImage) ?? "") : "",
  );
  const picture = $derived(
    failedVariant !== bannerImage
      ? buildMemberBannerPictureSources({ image: bannerImage })
      : undefined,
  );
  const sizes = $derived(previewWidth > 0 ? `${previewWidth}px` : "140px");
</script>

{#key `${bannerImage}:${uploadBanner.isError}`}
  <ImageCropper.Root
    src={currentSrc}
    onCropped={(blob) => uploadBanner.mutate(blob)}
    maxOutputSize={BANNER_MAX_OUTPUT}
    disabled={uploading}
  >
    <div
      class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 px-4 py-4 @sm:px-5 @md:grid-cols-[auto_minmax(0,1fr)_auto]"
      data-profile-banner-field=""
    >
      <ImageCropper.UploadTrigger
        aria-hidden="true"
        tabindex={-1}
        class={cn(
          "group relative col-span-2 row-start-2 block aspect-[5/2] w-full overflow-hidden rounded-lg bg-muted/50 @md:col-span-1 @md:row-start-1 @md:w-[140px] @md:rounded-md",
          uploading ? "cursor-wait" : "cursor-pointer",
        )}
      >
        <ImageCropper.Preview>
          {#snippet child({ src })}
            {#if src}
              {@const activePicture = src === currentSrc ? picture : undefined}
              <picture class="contents">
                {#each activePicture?.sources ?? [] as { type, srcset } (type)}
                  <source {type} {srcset} {sizes}>
                {/each}
                <img
                  src={activePicture?.src ?? src}
                  srcset={activePicture?.srcset}
                  sizes={activePicture ? sizes : undefined}
                  alt=""
                  class="size-full select-none object-cover"
                  draggable="false"
                  bind:clientWidth={previewWidth}
                  onerror={() => {
                    if (activePicture) {
                      failedVariant = bannerImage;
                      return;
                    }

                    failedPreview = bannerImage;
                  }}
                >
              </picture>
            {:else}
              <span
                class="flex size-full items-center justify-center rounded-[inherit] border border-dashed border-border text-muted-foreground transition-colors group-hover:border-muted-foreground/50 group-hover:text-foreground"
              >
                <ImagePlus class="size-5" />
              </span>
            {/if}
          {/snippet}
        </ImageCropper.Preview>
        {#if uploading}
          <span class="absolute inset-0 flex items-center justify-center bg-black/40 text-white">
            <LoaderCircle class="size-4 animate-spin" />
          </span>
        {/if}
      </ImageCropper.UploadTrigger>

      <div class="min-w-0">
        <p class="text-sm font-medium">{m.member_profile_banner_title()}</p>
        <p class="mt-px text-pretty text-[13px] text-muted-foreground">
          {m.member_profile_banner_hint()}
        </p>
        {#if uploadBanner.isError}
          <p role="alert" class="mt-px text-pretty text-[13px] text-destructive">
            {m.member_profile_banner_failed()}
          </p>
        {/if}
      </div>

      <div class="flex shrink-0 items-center gap-1">
        {#if bannerImage}
          <Button
            variant="ghost"
            size="sm"
            class="h-8 px-3 text-[13px] text-muted-foreground hover:text-foreground"
            disabled={uploading}
            onclick={() => void clearBanner.mutate({})}
          >
            {m.common_actions_remove()}
          </Button>
        {/if}
        <ImageCropper.UploadTrigger
          role="button"
          tabindex={uploading ? -1 : 0}
          aria-disabled={uploading}
          class={cn(
            buttonVariants({ variant: "secondary", size: "sm" }),
            "h-8 px-3 text-[13px]",
            uploading && "pointer-events-none opacity-50",
          )}
        >
          {bannerImage ? m.member_profile_banner_change() : m.member_profile_banner_upload()}
        </ImageCropper.UploadTrigger>
      </div>
    </div>

    <ImageCropper.Dialog>
      <ImageCropper.Cropper aspect={MEMBER_BANNER_ASPECT} cropShape="rect" />
      <ImageCropper.Controls>
        <ImageCropper.Crop />
        <ImageCropper.Cancel />
      </ImageCropper.Controls>
    </ImageCropper.Dialog>
  </ImageCropper.Root>
{/key}
