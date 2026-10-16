<script module lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import CreateAppDialogStory from "./CreateAppDialogStory.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Developer apps/Create app dialog",
    parameters: { layout: "fullscreen" },
  });

  const phone = { viewport: { value: "mobile1", isRotated: false } };

  const ICON_SIZE = 256;
  const SETTLE = { timeout: 5000 };

  const body = () => within(document.body);

  const storyIcon = async () => {
    const canvas = Object.assign(document.createElement("canvas"), {
      width: ICON_SIZE,
      height: ICON_SIZE,
    });
    const context = canvas.getContext("2d");

    if (context) {
      const gradient = context.createLinearGradient(0, 0, ICON_SIZE, ICON_SIZE);

      gradient.addColorStop(0, "#0ea5e9");
      gradient.addColorStop(1, "#4f46e5");
      context.fillStyle = gradient;
      context.fillRect(0, 0, ICON_SIZE, ICON_SIZE);
      context.fillStyle = "#ffffff";
      context.fillRect(72, 64, 28, 128);
      context.fillRect(156, 64, 28, 128);
      context.fillRect(72, 112, 112, 28);
    }

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));

    return new File([blob ?? new Blob()], "release-gate.png", { type: "image/png" });
  };

  const openWithName = async () => {
    await userEvent.click(await body().findByRole("button", { name: m.apps_create_action() }));
    await userEvent.type(await body().findByLabelText(m.apps_create_name_label()), "Release gate");
  };

  const dropOnTile = async (file: File) => {
    const tile = await body().findByRole("button", { name: m.apps_create_icon_add() });
    const dataTransfer = new DataTransfer();

    dataTransfer.items.add(file);
    tile.dispatchEvent(
      new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer }),
    );
    tile.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
  };

  const cropperImageLoaded = (crop: HTMLElement) => {
    const image = crop.closest("[role=dialog]")?.querySelector("img");

    return image?.complete === true && image.naturalWidth > 0;
  };

  const pickIcon = async () => {
    await openWithName();
    await dropOnTile(await storyIcon());

    const crop = await body().findByRole("button", { name: m.ui_image_cropper_crop() });

    await waitFor(() => expect(cropperImageLoaded(crop)).toBe(true), SETTLE);
    await waitFor(() => expect(crop).toBeEnabled(), SETTLE);
    await userEvent.click(crop);
    await expect(
      await body().findByRole("button", { name: m.apps_create_icon_change() }, SETTLE),
    ).toBeVisible();
  };

  const dropUnsupportedFile = async () => {
    await openWithName();
    await dropOnTile(new File(["%PDF-1.7"], "launch-plan.pdf", { type: "application/pdf" }));
    await expect(await body().findByRole("alert")).toHaveTextContent(
      m.apps_icon_unsupported_type(),
    );
  };

  const submitWithIcon = async () => {
    await pickIcon();
    await userEvent.click(body().getByRole("button", { name: m.apps_create_submit() }));
    await expect(body().getByRole("button", { name: m.apps_create_submit() })).toBeDisabled();
  };
</script>

{#snippet dialog(theme: StoryTheme)}
  <CreateAppDialogStory {theme} />
{/snippet}

<Story name="Empty" play={openWithName}>{@render dialog("dark")}</Story>

<Story name="Empty, light" play={openWithName}>{@render dialog("light")}</Story>

<Story name="Empty on a phone" globals={phone} play={openWithName}>{@render dialog("dark")}</Story>

<Story name="Image picked" play={pickIcon}>{@render dialog("dark")}</Story>

<Story name="Image picked, light" play={pickIcon}>{@render dialog("light")}</Story>

<Story name="Image picked on a phone" globals={phone} play={pickIcon}>
  {@render dialog("dark")}
</Story>

<Story name="Unsupported file" play={dropUnsupportedFile}>{@render dialog("dark")}</Story>

<Story name="Unsupported file, light" play={dropUnsupportedFile}>{@render dialog("light")}</Story>

<Story name="Unsupported file on a phone" globals={phone} play={dropUnsupportedFile}>
  {@render dialog("dark")}
</Story>

<Story name="Pending" play={submitWithIcon}>{@render dialog("dark")}</Story>

<Story name="Pending, light" play={submitWithIcon}>{@render dialog("light")}</Story>

<Story name="Pending on a phone" globals={phone} play={submitWithIcon}>
  {@render dialog("dark")}
</Story>
