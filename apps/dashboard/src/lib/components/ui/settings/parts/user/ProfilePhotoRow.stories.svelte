<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ProfilePhotoRow from "./ProfilePhotoRow.svelte";
  import ProfileSettingsPlayground from "./ProfileSettingsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Profile photo",
    component: ProfilePhotoRow,
  });
</script>

{#snippet photo(image: string | null, imageTransformedAt: number | null)}
  <ProfileSettingsPlayground state="populated">
    <div class="w-[480px] max-w-full rounded-xl border bg-background">
      <ProfilePhotoRow
        memberId="profile-photo-story"
        user={{ name: "Ada Lovelace", image, imageTransformedAt }}
      />
    </div>
  </ProfileSettingsPlayground>
{/snippet}

<Story name="Empty" asChild> {@render photo(null, null)} </Story>

<Story name="Populated" asChild> {@render photo("storybook/avatars/ada.png", 1)} </Story>

<Story name="Pending transforms" asChild>
  {@render photo("storybook/avatars/ada.png", null)}
</Story>

<Story name="Error" asChild> {@render photo("https://avatar.invalid/missing.png", null)} </Story>
