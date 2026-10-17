<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { FacehashAvatar } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import ImageUploadRow from "$lib/components/ui/settings/parts/fields/ImageUploadRow.svelte";
  import { APIClient, eq } from "$lib/effect";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    memberId: string;
    user: {
      readonly firstName?: string | null;
      readonly lastName?: string | null;
      readonly name?: string | null;
      readonly image?: string | null;
      readonly imageTransformedAt?: number | Date | null;
    };
  }

  const { memberId, user }: Props = $props();

  const imageMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["updateMemberImage"],
      mutationFn: Effect.fnUntraced(function* (file: File) {
        const client = yield* APIClient;

        const payload = new FormData();
        payload.append("image", file);

        return yield* client.Members.updateMemberImage({ payload, withResponse: true });
      }),
      onError: () => {
        toast.error(m.settings_user_profile_photo_failed());
      },
    }),
  );

  const name = $derived(userDisplayName(user));
  const localImage = $derived(
    user.image && /^(?:blob:|data:image\/)/iu.test(user.image) ? user.image : undefined,
  );
  const imageSrc = $derived(localImage ?? wrapApollo(user.image));
  const srcset = $derived(
    buildAvatarSrcset({ image: user.image, imageTransformedAt: user.imageTransformedAt }),
  );
</script>

{#key imageMutation.isError}
  <ImageUploadRow
    src={imageSrc}
    shape="round"
    title={m.settings_user_profile_photo_title()}
    hint={m.settings_user_profile_photo_hint()}
    changeLabel={m.settings_user_profile_photo_change()}
    triggerLabel={m.settings_user_profile_photo_change_label()}
    uploading={imageMutation.isPending}
    failure={imageMutation.isError ? m.settings_user_profile_photo_failed() : undefined}
    oncropped={(blob) => imageMutation.mutate(new File([blob], "profile.png", { type: blob.type }))}
  >
    {#snippet preview(src)}
      <FacehashAvatar
        id={memberId}
        {name}
        imageUrl={src}
        srcset={src === imageSrc ? srcset : undefined}
        sizes="56px"
        class="size-14"
      />
    {/snippet}
  </ImageUploadRow>
{/key}
