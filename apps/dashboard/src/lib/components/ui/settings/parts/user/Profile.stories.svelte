<script module lang="ts">
  import type { MemberCardPerson } from "$lib/components/identity/types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ProfileSettingsPlayground from "$lib/components/ui/settings/parts/user/ProfileSettingsPlayground.svelte";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import Profile from "./Profile.svelte";
  import ProfileCardSection from "./ProfileCardSection.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Profile",
    component: Profile,
    parameters: {
      layout: "fullscreen",
      viewport: {
        options: {
          desktop1280: {
            name: "Desktop 1280 x 900",
            styles: { width: "1280px", height: "900px" },
            type: "desktop",
          },
        },
      },
    },
  });

  const phone = { viewport: { value: "mobile1", isRotated: false } };
  const desktop = { viewport: { value: "desktop1280", isRotated: false } };
  const light = { darkMode: { current: "light" } };

  const WIDE_CARD_PERSON: MemberCardPerson = {
    subtitle: "Product designer",
    timeZone: null,
    inCallSince: null,
    customStatusEmoji: "🌴",
    customStatusText: "Back Monday",
    customStatusUntil: null,
    user: {
      id: STORY_ZERO_SESSION.userId,
      firstName: "Alexandria",
      lastName: "Montgomery",
      name: "Alexandria Montgomery",
      image: null,
      imageTransformedAt: null,
    },
  };

  const renamesWithFailure = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const firstName = await canvas.findByLabelText(m.settings_user_profile_first_name());

    await userEvent.clear(firstName);
    await userEvent.type(firstName, "Alex");
    await expect(
      await canvas.findByText(m.settings_user_profile_save_failed(), undefined, { timeout: 3000 }),
    ).toBeVisible();
  };

  const requiresFirstName = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const firstName = await canvas.findByLabelText(m.settings_user_profile_first_name());

    await userEvent.clear(firstName);
    await expect(
      await canvas.findByText(m.settings_user_profile_first_name_required(), undefined, {
        timeout: 3000,
      }),
    ).toBeVisible();
  };

  const SETTLE = { timeout: 5000 };

  const profileCard = (canvasElement: HTMLElement) =>
    canvasElement.querySelector<HTMLElement>("[data-profile-card-section]");

  const bannerFile = async () => {
    const canvas = document.createElement("canvas");

    canvas.width = 500;
    canvas.height = 200;

    const context = canvas.getContext("2d");

    if (context) {
      context.fillStyle = "#0f766e";
      context.fillRect(0, 0, 500, 200);
    }

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));

    return new File([blob ?? new Blob()], "banner.png", { type: "image/png" });
  };

  const previewsTheFilledCard = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => expect(profileCard(canvasElement)).not.toBeNull(), SETTLE);

    const preview = canvasElement.querySelector("[data-profile-card-preview]");

    await expect(preview?.querySelector('[data-member-profile="banner"]')).not.toBeNull();
    await expect(preview?.querySelectorAll("[data-profile-link]")).toHaveLength(3);
    await expect(within(canvasElement).getByLabelText(m.member_profile_bio_label())).toHaveValue(
      "Designing how teams decide.\nBased in London, usually up early.",
    );
  };

  const stacksThePreviewLast = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => expect(profileCard(canvasElement)).not.toBeNull(), SETTLE);

    const preview = canvasElement.querySelector<HTMLElement>("[data-profile-card-preview]");
    const fields = canvasElement.querySelector<HTMLElement>("[data-profile-card-fields]");

    await expect(preview?.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      (fields?.getBoundingClientRect().bottom ?? Number.POSITIVE_INFINITY) - 1,
    );
  };

  const sticksBesideTheForm = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => expect(profileCard(canvasElement)).not.toBeNull(), SETTLE);

    const preview = canvasElement.querySelector<HTMLElement>("[data-profile-card-preview]");
    const banner = canvasElement.querySelector<HTMLElement>("[data-profile-banner-field]");
    const card = preview?.querySelector<HTMLElement>("[inert]");

    await expect(preview?.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      (banner?.getBoundingClientRect().right ?? Number.POSITIVE_INFINITY) - 1,
    );
    await expect(card && getComputedStyle(card).position).toBe("sticky");
  };

  const rejectsABadLink = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(
      await canvas.findByRole("button", { name: m.member_profile_links_add() }),
    );

    const input = await canvas.findByRole("textbox", {
      name: m.member_profile_links_item_label({ position: 1 }),
    });

    await userEvent.type(input, "not a link");
    await userEvent.tab();
    await expect(await canvas.findByText(m.member_profile_links_invalid())).toBeVisible();
  };

  const bannerUploadFails = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => expect(profileCard(canvasElement)).not.toBeNull(), SETTLE);

    const input = canvasElement.querySelector<HTMLInputElement>(
      "[data-profile-card-section] input[type=file]",
    );

    if (input) await userEvent.upload(input, await bannerFile());

    const crop = await within(document.body).findByRole("button", {
      name: m.ui_image_cropper_crop(),
    });

    await userEvent.click(crop);
    await expect(
      await within(canvasElement).findByText(m.member_profile_banner_failed(), undefined, {
        timeout: 10_000,
      }),
    ).toBeVisible();
  };

  const bioSaveFails = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const bio = await canvas.findByLabelText(m.member_profile_bio_label());

    await userEvent.type(bio, " Say hi.");
    await expect(
      await canvas.findByText(m.settings_user_profile_save_failed(), undefined, { timeout: 3000 }),
    ).toBeVisible();
  };
</script>

<Story name="Populated" asChild>
  <ProfileSettingsPlayground state="populated"><Profile /></ProfileSettingsPlayground>
</Story>

<Story name="Populated, light" asChild parameters={light}>
  <ProfileSettingsPlayground state="populated"><Profile /></ProfileSettingsPlayground>
</Story>

<Story name="Phone" asChild globals={phone}>
  <ProfileSettingsPlayground state="populated"><Profile /></ProfileSettingsPlayground>
</Story>

<Story name="Hidden join offer" asChild>
  <ProfileSettingsPlayground state="populated" hiddenJoinOffer
    ><Profile /></ProfileSettingsPlayground
  >
</Story>

<Story name="Name required" asChild play={requiresFirstName}>
  <ProfileSettingsPlayground state="populated"><Profile /></ProfileSettingsPlayground>
</Story>

<Story name="Name save failed" asChild play={renamesWithFailure}>
  <ProfileSettingsPlayground state="populated" saveFails><Profile /></ProfileSettingsPlayground>
</Story>

<Story name="Loading" asChild>
  <ProfileSettingsPlayground state="loading"><Profile /></ProfileSettingsPlayground>
</Story>

<Story name="Error" asChild>
  <ProfileSettingsPlayground state="error"><Profile /></ProfileSettingsPlayground>
</Story>

<Story name="Empty" asChild>
  <ProfileSettingsPlayground state="empty"><Profile /></ProfileSettingsPlayground>
</Story>

<Story name="Profile card, empty" asChild play={rejectsABadLink}>
  <ProfileSettingsPlayground state="populated"><Profile /></ProfileSettingsPlayground>
</Story>

<Story name="Profile card, filled" asChild play={previewsTheFilledCard}>
  <ProfileSettingsPlayground state="populated" profile="filled"
    ><Profile /></ProfileSettingsPlayground
  >
</Story>

<Story name="Profile card, filled, light" asChild parameters={light} play={stacksThePreviewLast}>
  <ProfileSettingsPlayground state="populated" profile="filled"
    ><Profile /></ProfileSettingsPlayground
  >
</Story>

<Story name="Profile card, phone" asChild globals={phone} play={stacksThePreviewLast}>
  <ProfileSettingsPlayground state="populated" profile="filled"
    ><Profile /></ProfileSettingsPlayground
  >
</Story>

<Story name="Profile card, empty, phone" asChild globals={phone}>
  <ProfileSettingsPlayground state="populated"><Profile /></ProfileSettingsPlayground>
</Story>

{#snippet wideCard()}
  <div class="mx-auto w-full max-w-[62rem] px-10 pt-11 pb-[60vh]">
    <ProfileCardSection
      memberId={STORY_ZERO_SESSION.memberId}
      person={WIDE_CARD_PERSON}
      signInEmail="alexandria@northwind.studio"
      workspaceName="Northwind Studio"
    />
  </div>
{/snippet}

<Story name="Profile card, wide container" asChild globals={desktop} play={sticksBesideTheForm}>
  <ProfileSettingsPlayground state="populated" profile="filled">
    {@render wideCard()}
  </ProfileSettingsPlayground>
</Story>

<Story name="Profile card, wide container, light" asChild globals={desktop} parameters={light}>
  <ProfileSettingsPlayground state="populated" profile="filled">
    {@render wideCard()}
  </ProfileSettingsPlayground>
</Story>

<Story name="Profile card, wide container, empty" asChild globals={desktop}>
  <ProfileSettingsPlayground state="populated">{@render wideCard()}</ProfileSettingsPlayground>
</Story>

<Story name="Profile card, banner upload failed" asChild play={bannerUploadFails}>
  <ProfileSettingsPlayground state="populated"><Profile /></ProfileSettingsPlayground>
</Story>

<Story name="Profile card, save failed" asChild play={bioSaveFails}>
  <ProfileSettingsPlayground state="populated" profile="filled" saveFails
    ><Profile /></ProfileSettingsPlayground
  >
</Story>

<Story name="Profile card, loading" asChild>
  <ProfileSettingsPlayground state="populated" profileState="loading"
    ><Profile /></ProfileSettingsPlayground
  >
</Story>

<Story name="Profile card, failed to load" asChild>
  <ProfileSettingsPlayground state="populated" profileState="error"
    ><Profile /></ProfileSettingsPlayground
  >
</Story>
