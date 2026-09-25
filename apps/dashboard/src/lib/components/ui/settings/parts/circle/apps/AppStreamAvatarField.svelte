<script lang="ts">
  import type { AppAvatar } from "$lib/identity/actorIdentity";
  import type { AppStreamAvatarChoice } from "./appStreamFormSchema";
  import Upload from "@lucide/svelte/icons/upload";
  import { m } from "@reintersect/copy/messages";
  import { Button, buttonVariants, ImageCropper } from "@reintersect/ui";
  import { AppStreamAvatar } from "$lib/components/identity";
  import AppStreamLogoPicker from "./AppStreamLogoPicker.svelte";

  interface Props {
    value?: AppStreamAvatarChoice;
    initial?: AppAvatar;
    disabled: boolean;
  }

  let { value = $bindable(), initial, disabled }: Props = $props();

  const GLYPH_AVATAR: AppAvatar = { kind: "glyph" };

  const fileUrl = $derived(value?._tag === "file" ? URL.createObjectURL(value.file) : undefined);
  const preview = $derived.by(() => {
    if (value === undefined) return initial ?? GLYPH_AVATAR;
    if (value._tag === "toolkit") return { kind: "toolkit" as const, slug: value.slug };
    if (fileUrl !== undefined) return { kind: "image" as const, url: fileUrl };

    return GLYPH_AVATAR;
  });

  $effect(() => {
    const url = fileUrl;
    if (url === undefined) return;

    return () => URL.revokeObjectURL(url);
  });

  const onCropped = (blob: Blob) => {
    value = { _tag: "file", file: new File([blob], "avatar.png", { type: blob.type }) };
  };
</script>

<div class="space-y-2">
  <p class="text-sm font-medium leading-none">{m.settings_circle_apps_avatar_label()}</p>
  <ImageCropper.Root {onCropped} {disabled}>
    <div class="flex items-center gap-3">
      <AppStreamAvatar avatar={preview} class="size-14 shrink-0" />
      <div class="grid min-w-0 flex-1 gap-2 @sm:flex @sm:flex-wrap @sm:items-center">
        <ImageCropper.UploadTrigger
          role="button"
          tabindex={disabled ? -1 : 0}
          aria-disabled={disabled}
          class={buttonVariants({
            variant: "outline",
            size: "sm",
            class: "w-full justify-start @sm:w-auto @sm:justify-center",
          })}
        >
          <Upload />
          {m.settings_circle_apps_avatar_upload()}
        </ImageCropper.UploadTrigger>
        <AppStreamLogoPicker
          selectedSlug={value?._tag === "toolkit" ? value.slug : undefined}
          {disabled}
          class="w-full justify-start @sm:w-auto @sm:justify-center"
          onselect={(slug) => {
            value = { _tag: "toolkit", slug };
          }}
        />
        {#if preview.kind !== "glyph"}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            class="justify-self-start text-muted-foreground"
            {disabled}
            onclick={() => {
              value = { _tag: "none" };
            }}
          >
            {m.common_actions_remove()}
          </Button>
        {/if}
      </div>
    </div>
    <ImageCropper.Dialog>
      <ImageCropper.Cropper aspect={1} cropShape="round" />
      <ImageCropper.Controls>
        <ImageCropper.Crop />
        <ImageCropper.Cancel />
      </ImageCropper.Controls>
    </ImageCropper.Dialog>
  </ImageCropper.Root>
</div>
