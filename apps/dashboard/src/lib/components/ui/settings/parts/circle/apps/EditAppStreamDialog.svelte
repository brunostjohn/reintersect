<script lang="ts">
  import type { AppStreamAvatarChoice, AppStreamFormValues } from "./appStreamFormSchema";
  import type { AppStreamSettingsRowData } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Dialog, Drawer, IsPhone } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { useZeroMutation } from "$lib/components/zero";
  import { eq } from "$lib/effect";
  import { appStreamAvatar } from "$lib/identity/actorIdentity";
  import AppStreamForm from "./AppStreamForm.svelte";
  import { uploadAppStreamAvatar } from "./appStreamApi";

  interface Props {
    open: boolean;
    slug: string;
    stream: AppStreamSettingsRowData;
    onOpenChange: (open: boolean) => void;
  }

  const { open, slug, stream, onOpenChange }: Props = $props();

  const isPhone = new IsPhone();
  const update = useZeroMutation(() => ({
    mutator: mutators.appStream.update,
    errorMessage: m.settings_circle_apps_edit_save_failed(),
  }));
  const setDelivery = useZeroMutation(() => ({
    mutator: mutators.appStream.setDelivery,
    errorMessage: m.settings_circle_apps_edit_save_failed(),
  }));

  const title = $derived(m.settings_circle_apps_edit_title({ name: stream.name }));
  const initial = $derived({
    fields: { name: stream.name, delivery: stream.delivery },
    avatar: appStreamAvatar(stream),
  });

  const avatarFields = (avatar: AppStreamAvatarChoice | undefined) => {
    if (avatar?._tag === "toolkit") {
      return { avatarUrl: null, avatarToolkitSlug: avatar.slug, clearAvatarKey: true };
    }
    if (avatar?._tag === "none") {
      return { avatarUrl: null, avatarToolkitSlug: null, clearAvatarKey: true };
    }

    return undefined;
  };

  const applyChanges = ({ name, delivery, avatar }: AppStreamFormValues) => {
    const avatarChange = avatarFields(avatar);

    if (name !== stream.name || avatarChange !== undefined) {
      void update.mutate({
        id: stream.id,
        name: name === stream.name ? undefined : name,
        ...avatarChange,
      });
    }
    if (delivery !== stream.delivery) void setDelivery.mutate({ id: stream.id, delivery });

    onOpenChange(false);
  };

  const uploadThenSave = createMutation(() =>
    eq.mutationOptions({
      mutationFn: (values: AppStreamFormValues & { avatar: { _tag: "file"; file: File } }) =>
        uploadAppStreamAvatar({ slug, streamId: stream.id, file: values.avatar.file }).pipe(
          Effect.as(values),
        ),
      onSuccess: applyChanges,
      onError: () => {
        toast.error(m.settings_circle_apps_edit_save_failed_try_again());
      },
    }),
  );

  const save = (values: AppStreamFormValues) => {
    const { avatar } = values;

    if (avatar?._tag === "file") {
      uploadThenSave.mutate({ ...values, avatar });
      return;
    }

    applyChanges(values);
  };
</script>

{#if isPhone.current}
  <Drawer.Root {open} {onOpenChange} fixed repositionInputs={false}>
    <Drawer.Content class="max-h-[90dvh] overflow-hidden border-0">
      <Drawer.Header class="shrink-0 text-left">
        <Drawer.Title>{title}</Drawer.Title>
      </Drawer.Header>
      <div class="min-h-0 overflow-y-auto px-4 pb-6 pt-1">
        {@render content()}
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Dialog.Root {open} {onOpenChange}>
    <Dialog.Content class="max-w-lg">
      <Dialog.Header>
        <Dialog.Title>{title}</Dialog.Title>
      </Dialog.Header>
      {@render content()}
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#snippet content()}
  <AppStreamForm
    mode="edit"
    {initial}
    pending={uploadThenSave.isPending}
    onSubmit={save}
    onCancel={() => onOpenChange(false)}
  />
{/snippet}
