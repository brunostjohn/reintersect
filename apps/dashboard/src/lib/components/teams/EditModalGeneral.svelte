<script lang="ts">
  import type { EditModalChildProps } from "$lib/components/teams/editModalTypes";
  import Upload from "@lucide/svelte/icons/upload";
  import UploadIcon from "@lucide/svelte/icons/upload";
  import { Avatar, ImageCropper } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import DeleteCircleModal from "$lib/components/teams/DeleteCircleModal.svelte";
  import VisibilitySelect from "$lib/components/teams/VisibilitySelect.svelte";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
  import { APIClient, eq } from "$lib/effect";
  import { dev } from "$lib/utils";

  const { slug, name, imageUrl, onSuccess }: EditModalChildProps & { onSuccess: () => void } =
    $props();

  const teamMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (banner: File) {
        const client = yield* APIClient;

        const payload = new FormData();
        payload.append("banner", banner);

        return yield* client.Teams.updateTeam({
          payload,
          path: { slug },
          withResponse: true,
        });
      }),
      onSuccess: () => {
        toast.success("Banner updated");
        onSuccess();
      },
      onError: (e) => {
        toast.error("Failed to update banner", {
          description: dev ? JSON.stringify(e) : undefined,
        });
      },
    }),
  );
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
    <p class="mb-6 text-sm text-muted-foreground">Change your circle's banner, name, and more.</p>
    <div class="flex flex-col items-start justify-start gap-2 align-middle">
      <p class="mb-2 text-sm font-medium">Banner</p>
      {#key teamMutation.isPending}
        <ImageCropper.Root {onCropped} src={imageUrl}>
          <ImageCropper.UploadTrigger>
            <ImageCropper.Preview>
              {#snippet child({ src })}
                <div class="relative">
                  <Avatar.Root
                    class="aspect-[44_/_9] h-20 w-auto rounded-md ring-2 ring-accent ring-offset-2 ring-offset-background"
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

  <div class="flex flex-col items-start justify-start pb-4 align-middle">
    <p class="font-medium">Access</p>
    <p class="mb-4 text-sm text-muted-foreground">
      Control who can see and interact with this circle.
    </p>
    <VisibilitySelect {slug} />
  </div>

  <div class="flex flex-col items-start justify-start align-middle">
    <p class="mb-1 font-medium">Danger zone</p>
    <p class="mb-4 text-sm text-muted-foreground">
      These actions are irreversible. Please proceed with caution.
    </p>
    <DeleteCircleModal {slug} {name} {onSuccess} />
  </div>
</SettingPartContainer>
