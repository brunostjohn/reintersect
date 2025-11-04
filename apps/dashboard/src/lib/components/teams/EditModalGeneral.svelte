<script lang="ts">
  import { Avatar, ImageCropper } from "@reintersect/ui";
  import { Upload, UploadIcon } from "@reintersect/ui/icons";
  import { toast } from "svelte-sonner";
  import type { EditModalChildProps } from "./editModalTypes";
  import DeleteCircleModal from "./DeleteCircleModal.svelte";
  import { edenRaw } from "$lib/backendClient";
  import { dev } from "$app/environment";
  import SettingPartContainer from "../ui/settings/SettingPartContainer.svelte";
  import { createMutation } from "@tanstack/svelte-query";

  const { slug, name, imageUrl, onSuccess }: EditModalChildProps & { onSuccess: () => void } =
    $props();

  const teamMutation = createMutation(() => ({
    mutationFn: async (banner: File) => {
      const { data, error } = await edenRaw.team({ slug }).patch(
        { banner },
        {
          headers: {
            transformed: true,
          },
        }
      );
      if (error)
        throw error instanceof Error
          ? error
          : new Error("Failed to update team banner", { cause: error });
      return data;
    },
    onSuccess: async () => {
      toast.success("Banner updated");
      onSuccess();
    },
    onError: (e) => {
      toast.error("Failed to update banner", { description: dev ? e.message : undefined });
    },
  }));
  const mutate = (banner: File) => {
    teamMutation.mutateAsync(banner);
  };

  const onCropped = async (url: string) => {
    const blob = await fetch(url).then((r) => r.blob());
    const file = new File([blob], "banner.png", { type: "image/png" });

    await mutate(file);
  };
</script>

<SettingPartContainer title="General" description="Configure how others see your circle." inModal>
  <div class="flex flex-col items-start justify-start pb-4 align-middle">
    <p class="font-medium">Appearance</p>
    <p class="text-muted-foreground mb-6 text-sm">Change your circle's banner, name, and more.</p>
    <div class="flex flex-col items-start justify-start gap-2 align-middle">
      <p class="mb-2 text-sm font-medium">Banner</p>
      {#key teamMutation.isPending}
        <ImageCropper.Root {onCropped} src={imageUrl}>
          <ImageCropper.UploadTrigger>
            <ImageCropper.Preview>
              {#snippet child({ src })}
                <div class="relative">
                  <Avatar.Root
                    class="ring-accent ring-offset-background aspect-[44_/_9] h-20 w-auto rounded-md ring-2 ring-offset-2"
                  >
                    <Avatar.Image {src} />
                    <Avatar.Fallback class="rounded-md">
                      <Upload class="size-4" />
                      <span class="sr-only">Upload image</span>
                    </Avatar.Fallback>
                  </Avatar.Root>
                  {#if src}
                    <div
                      class="bg-muted absolute -bottom-4 -right-4 flex items-center rounded-full p-2"
                    >
                      <UploadIcon class="size-5" />
                    </div>
                  {/if}
                </div>
              {/snippet}
            </ImageCropper.Preview>
          </ImageCropper.UploadTrigger>
          <ImageCropper.Dialog>
            <ImageCropper.Cropper aspect={44 / 9} cropShape="rect" />
            <ImageCropper.Controls>
              <ImageCropper.Crop />
              <ImageCropper.Cancel />
            </ImageCropper.Controls>
          </ImageCropper.Dialog>
        </ImageCropper.Root>
      {/key}
    </div>
  </div>

  <div class="flex flex-col items-start justify-start pt-4 align-middle">
    <p class="mb-1 font-medium">Danger zone</p>
    <p class="text-muted-foreground mb-4 text-sm">
      These actions are irreversible. Please proceed with caution.
    </p>
    <DeleteCircleModal {slug} {name} {onSuccess} />
  </div>
</SettingPartContainer>
