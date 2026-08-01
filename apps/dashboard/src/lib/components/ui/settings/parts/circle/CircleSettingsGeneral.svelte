<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Pencil from "@lucide/svelte/icons/pencil";
  import { Avatar, ImageCropper } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { useZeroQuery } from "$lib/components/zero";
  import { APIClient, eq } from "$lib/effect";
  import { dev, getRedirectUrl } from "$lib/utils";
  import CircleDescriptionForm from "./CircleDescriptionForm.svelte";
  import CircleSettingsPage from "./CircleSettingsPage.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug }));
  const bannerUrl = $derived(
    circleQuery.current?.image
      ? getRedirectUrl("banner", circleQuery.current.image)
      : `https://avatar.vercel.sh/${slug}`,
  );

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
      },
      onError: (error) => {
        toast.error("Failed to update banner", {
          description: dev ? JSON.stringify(error) : undefined,
        });
      },
    }),
  );

  const onCropped = async (url: string) => {
    const blob = await fetch(url).then((response) => response.blob());
    const file = new File([blob], "banner.png", { type: "image/png" });

    teamMutation.mutate(file);
  };
</script>

{#if circleQuery.current}
  <CircleSettingsPage
    {slug}
    title="General"
    description="Customize how this circle appears across the workspace."
  >
    <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
      {#key teamMutation.isError}
        <ImageCropper.Root {onCropped} src={bannerUrl} disabled={teamMutation.isPending}>
          <div class="px-4 py-4 sm:px-5">
            <div class="min-w-0">
              <p class="text-sm font-medium">Banner</p>
              <p class="mt-px text-[13px] text-muted-foreground">
                Displayed at the top of the circle's message board
              </p>
            </div>

            <ImageCropper.UploadTrigger
              role="button"
              tabindex={teamMutation.isPending ? -1 : 0}
              aria-disabled={teamMutation.isPending}
              aria-label={teamMutation.isPending ? "Uploading banner" : "Upload a new banner image"}
              aria-busy={teamMutation.isPending}
              class={`group relative mt-3 block w-full overflow-hidden rounded-lg border bg-muted text-left outline-none transition-colors hover:border-muted-foreground/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${teamMutation.isPending ? "cursor-wait" : "cursor-pointer"}`}
            >
              <ImageCropper.Preview>
                {#snippet child({ src })}
                  <Avatar.Root
                    class="aspect-[3_/_1] h-auto w-full rounded-none bg-gradient-to-br from-primary/10 via-primary/20 to-primary/40 sm:aspect-[44_/_9]"
                  >
                    <Avatar.Image {src} alt="Circle banner" class="object-cover" />
                    <Avatar.Fallback class="rounded-none bg-transparent">
                      <span class="sr-only">No banner image</span>
                    </Avatar.Fallback>
                  </Avatar.Root>
                {/snippet}
              </ImageCropper.Preview>
              <span
                class="pointer-events-none absolute right-2 top-2 inline-flex size-8 items-center justify-center rounded-md border border-white/20 bg-black/60 text-white shadow-sm backdrop-blur-sm transition-colors group-hover:bg-black/75"
                aria-hidden="true"
              >
                {#if teamMutation.isPending}
                  <LoaderCircle class="size-3.5 animate-spin" />
                {:else}
                  <Pencil class="size-3.5" strokeWidth={1.75} />
                {/if}
              </span>
            </ImageCropper.UploadTrigger>
            <p class="mt-2 text-xs text-muted-foreground/70">
              Recommended size: 1760 × 360 px (44:9).
            </p>
          </div>
          <ImageCropper.Dialog>
            <ImageCropper.Cropper aspect={44 / 9} cropShape="rect" />
            <ImageCropper.Controls>
              <ImageCropper.Crop />
              <ImageCropper.Cancel />
            </ImageCropper.Controls>
          </ImageCropper.Dialog>
        </ImageCropper.Root>
      {/key}

      <CircleDescriptionForm
        circleId={circleQuery.current.id}
        description={circleQuery.current.description}
      />
    </div>
  </CircleSettingsPage>
{/if}
