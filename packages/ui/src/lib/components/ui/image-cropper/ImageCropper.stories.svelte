<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import * as ImageCropper from "./index";

  const { Story } = defineMeta({
    title: "ImageCropper",
    component: ImageCropper.Root,
    tags: ["autodocs"],
  });

  const avatarSrc = `data:image/svg+xml;utf8,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200"><rect width="1200" height="1200" fill="#6366f1"/><circle cx="600" cy="480" r="220" fill="#e0e7ff"/><rect x="300" y="760" width="600" height="440" rx="220" fill="#e0e7ff"/></svg>',
  )}`;

  const bannerSrc = `data:image/svg+xml;utf8,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="4400" height="900"><defs><linearGradient id="g"><stop offset="0" stop-color="#0ea5e9"/><stop offset="1" stop-color="#a855f7"/></linearGradient></defs><rect width="4400" height="900" fill="url(#g)"/></svg>',
  )}`;
</script>

{#snippet dialog()}
  <ImageCropper.Dialog>
    <ImageCropper.Cropper />
    <ImageCropper.Controls>
      <ImageCropper.Crop />
      <ImageCropper.Cancel />
    </ImageCropper.Controls>
  </ImageCropper.Dialog>
{/snippet}

<Story name="Empty" asChild>
  <ImageCropper.Root maxOutputSize={512}>
    <ImageCropper.UploadTrigger> <ImageCropper.Preview /> </ImageCropper.UploadTrigger>
    {@render dialog()}
  </ImageCropper.Root>
</Story>

<Story name="Avatar" asChild>
  <ImageCropper.Root src={avatarSrc} maxOutputSize={512}>
    <ImageCropper.UploadTrigger> <ImageCropper.Preview /> </ImageCropper.UploadTrigger>
    {@render dialog()}
  </ImageCropper.Root>
</Story>

<Story name="Banner" asChild>
  <ImageCropper.Root src={bannerSrc} maxOutputSize={2560}>
    <ImageCropper.UploadTrigger>
      <ImageCropper.Preview>
        {#snippet child({ src })}
          <img {src} alt="" class="h-24 w-[480px] rounded-lg object-cover">
        {/snippet}
      </ImageCropper.Preview>
    </ImageCropper.UploadTrigger>
    {@render dialog()}
  </ImageCropper.Root>
</Story>

<Story name="Disabled" asChild>
  <ImageCropper.Root src={avatarSrc} maxOutputSize={512} disabled>
    <ImageCropper.UploadTrigger> <ImageCropper.Preview /> </ImageCropper.UploadTrigger>
    {@render dialog()}
  </ImageCropper.Root>
</Story>
