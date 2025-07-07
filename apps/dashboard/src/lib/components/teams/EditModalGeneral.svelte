<script lang="ts">
  import { Avatar, ImageCropper } from "@reintersect/ui";
  import { Upload, UploadIcon } from "@reintersect/ui/icons";
  import { toast } from "svelte-sonner";
  import type { EditModalChildProps } from "./editModalTypes";
  import DeleteCircleModal from "./DeleteCircleModal.svelte";
  import { queries } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";
  import { dev } from "$app/environment";
  import SettingPartContainer from "../ui/settings/SettingPartContainer.svelte";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { Effect } from "effect";

  const { slug, name, imageUrl, onSuccess }: EditModalChildProps & { onSuccess: () => void } =
    $props();

  const queryClient = useQueryClient();
  const options = $derived(queries.team({ slug }).patch.mutationOptions());
  const teamMutation = createMutation(reactiveQueryArgs(() => options));
  const mutate = (banner: File) =>
    Effect.runPromiseExit(
      Effect.tryPromise(() => $teamMutation.mutateAsync({ banner })).pipe((e) =>
        Effect.match(e, {
          onFailure: (e) => {
            toast.error("Failed to update banner", {
              description: dev ? e.message : undefined,
            });
          },
          onSuccess: () => {
            queryClient.cancelQueries({
              queryKey: queries.team({ slug }).get.queryOptions().queryKey,
            });
            queryClient.invalidateQueries({
              queryKey: queries.team({ slug }).get.queryOptions().queryKey,
            });
            queryClient.refetchQueries({
              queryKey: queries.team({ slug }).get.queryOptions().queryKey,
            });
            toast.success("Banner updated");
          },
        })
      )
    );

  const onCropped = async (url: string) => {
    const blob = await fetch(url).then((r) => r.blob());
    const file = new File([blob], "banner.png", { type: "image/png" });

    await mutate(file);
  };
</script>

<SettingPartContainer title="General" description="Configure how others see your circle.">
  <div class="flex flex-col items-start justify-start pb-4 align-middle">
    <p class="font-medium">Appearance</p>
    <p class="mb-6 text-sm text-muted-foreground">Change your circle's banner, name, and more.</p>
    <div class="flex flex-col items-start justify-start gap-2 align-middle">
      <p class="mb-2 text-sm font-medium">Banner</p>
      {#key $teamMutation.isPending}
        <ImageCropper.Root {onCropped} src={imageUrl}>
          <ImageCropper.UploadTrigger>
            <ImageCropper.Preview>
              {#snippet child({ src })}
                <div class="relative">
                  <Avatar.Root
                    class="aspect-[44_/_9] h-32 w-auto rounded-md ring-2 ring-accent ring-offset-2 ring-offset-background"
                  >
                    <Avatar.Image {src} />
                    <Avatar.Fallback class="rounded-md">
                      <Upload class="size-4" />
                      <span class="sr-only">Upload image</span>
                    </Avatar.Fallback>
                  </Avatar.Root>
                  {#if src}
                    <div
                      class="absolute -bottom-4 -right-4 flex items-center rounded-full bg-muted p-2"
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
    <p class="mb-4 text-sm text-muted-foreground">
      These actions are irreversible. Please proceed with caution.
    </p>
    <DeleteCircleModal {slug} {name} {onSuccess} />
  </div>
</SettingPartContainer>
