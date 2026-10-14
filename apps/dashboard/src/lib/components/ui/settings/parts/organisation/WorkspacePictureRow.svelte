<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import OrgAvatarWrapper from "@reintersect/ui/components/OrgAvatarWrapper";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import ImageUploadRow from "$lib/components/ui/settings/parts/fields/ImageUploadRow.svelte";
  import { APIClient, eq } from "$lib/effect";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    workspace: {
      readonly id: string;
      readonly name?: string | null;
      readonly logo?: string | null;
    };
  }

  const { workspace }: Props = $props();

  const imageMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["updateWorkspaceImage"],
      mutationFn: Effect.fnUntraced(function* (file: File) {
        const client = yield* APIClient;

        const payload = new FormData();
        payload.append("image", file);

        return yield* client.Workspaces.updateWorkspaceImage({ payload, withResponse: true });
      }),
      onError: () => {
        toast.error(m.settings_workspace_profile_image_save_failed());
      },
    }),
  );
</script>

{#key imageMutation.isError}
  <ImageUploadRow
    src={wrapApollo(workspace.logo)}
    shape="square"
    title={m.settings_workspace_profile_picture_label()}
    hint={m.settings_workspace_general_picture_hint()}
    changeLabel={m.settings_user_profile_photo_change()}
    triggerLabel={m.settings_workspace_general_picture_change_label()}
    uploading={imageMutation.isPending}
    failure={imageMutation.isError ? m.settings_workspace_profile_image_save_failed() : undefined}
    oncropped={(blob) =>
      imageMutation.mutate(new File([blob], "workspace.png", { type: blob.type }))}
  >
    {#snippet preview(src)}
      <OrgAvatarWrapper
        {src}
        name={workspace.name ?? ""}
        orgId={workspace.id}
        sizes="48px"
        class="size-12"
        fallbackClass="text-sm"
      />
    {/snippet}
  </ImageUploadRow>
{/key}
