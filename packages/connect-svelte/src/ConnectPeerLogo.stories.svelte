<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import ConnectPeerLogo from "./ConnectPeerLogo.svelte";

  const { Story } = defineMeta({
    title: "Connect/Peer logo",
    component: ConnectPeerLogo,
  });

  const SIZES = ["size-4", "size-5", "size-6", "size-7", "size-8", "size-10", "size-16"];

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const MISSING_LOGO = "https://invalid.example/reintersect-logo.png";

  const LOGO = `data:image/svg+xml;utf8,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#0f172a"/><circle cx="32" cy="32" r="16" fill="#38bdf8"/></svg>',
  )}`;

  const tilesSettle = (canvasElement: HTMLElement) =>
    waitFor(() => {
      const tiles = canvasElement.querySelectorAll("[data-face]");

      expect(tiles.length).toBeGreaterThan(0);
      for (const tile of tiles) {
        expect(tile.querySelector("img")).toBeNull();
        expect(tile.textContent?.trim()).toBe("RE");
      }
    });
</script>

{#snippet besideNames(avatarUrl: string | null)}
  <div class="flex flex-col gap-4 bg-background p-4 text-sm">
    <span class="flex items-center gap-1.5 text-muted-foreground">
      <ConnectPeerLogo
        id="peer-reintersect"
        name="Reintersect"
        {avatarUrl}
        class="size-4"
        fallbackClass="text-[7px]"
      />
      Reintersect
    </span>
    <span class="flex items-center gap-3 text-[22px] font-semibold tracking-[-0.02em]">
      <ConnectPeerLogo
        id="peer-reintersect"
        name="Reintersect"
        {avatarUrl}
        class="size-7"
        fallbackClass="text-xs"
      />
      Reintersect
    </span>
    <span class="flex items-center gap-3 text-base font-medium">
      <ConnectPeerLogo id="peer-reintersect" name="Reintersect" {avatarUrl} class="size-10" />
      Reintersect
    </span>
  </div>
{/snippet}

<Story
  name="Initials fallback"
  args={{ id: "peer-acme", name: "Acme", avatarUrl: null, class: "size-7" }}
/>
<Story
  name="Broken image falls back"
  args={{
    id: "peer-rocicorp",
    name: "Rocicorp",
    avatarUrl: "https://invalid.example/logo.png",
    class: "size-7",
  }}
  play={async ({ canvasElement }) => {
    const image = canvasElement.querySelector("img");
    if (image) expect(image.classList.contains("invisible")).toBe(true);

    await waitFor(() => {
      expect(canvasElement.querySelector("img")).toBeNull();
      expect(canvasElement.querySelector("[data-face]")?.textContent?.trim()).toBe("RO");
    });
  }}
/>
<Story name="Radius follows the size" asChild>
  <div class="flex items-end gap-3 bg-background p-4">
    {#each SIZES as size (size)}
      <ConnectPeerLogo id="peer-rocicorp" name="Rocicorp" avatarUrl={null} class={size} />
    {/each}
  </div>
</Story>
<Story name="Caller rounding is ignored" asChild>
  <div class="flex items-center gap-3 bg-background p-4">
    <ConnectPeerLogo id="peer-acme" name="Acme" avatarUrl={null} class="size-10 rounded-full" />
    <ConnectPeerLogo id="peer-acme" name="Acme" avatarUrl={null} class="size-10 rounded-xl" />
    <ConnectPeerLogo id="peer-acme" name="Acme" avatarUrl={null} class="size-10" />
  </div>
</Story>
<Story name="Beside text" asChild>
  <div class="flex flex-col gap-3 bg-background p-4 text-sm">
    <span class="flex items-center gap-1.5 text-muted-foreground">
      <ConnectPeerLogo
        id="peer-rocicorp"
        name="Rocicorp"
        avatarUrl={null}
        class="size-4"
        fallbackClass="text-[7px]"
      />
      Rocicorp
    </span>
    <span class="flex items-center gap-3 text-[22px] font-semibold tracking-[-0.02em]">
      <ConnectPeerLogo
        id="peer-rocicorp"
        name="Rocicorp"
        avatarUrl={null}
        class="size-7"
        fallbackClass="text-xs"
      />
      Rocicorp
    </span>
  </div>
</Story>
<Story name="One colour per workspace" asChild>
  <div class="flex items-center gap-2">
    <ConnectPeerLogo
      id="peer-acme-design"
      organizationId="org-acme"
      name="Acme"
      avatarUrl={null}
      class="size-7"
    />
    <ConnectPeerLogo
      id="peer-acme-launch"
      organizationId="org-acme"
      name="Acme"
      avatarUrl={null}
      class="size-7"
    />
  </div>
</Story>
<Story
  name="Missing logo beside the name"
  asChild
  play={async ({ canvasElement }) => {
    await tilesSettle(canvasElement);
  }}
>
  {@render besideNames(MISSING_LOGO)}
</Story>
<Story
  name="Missing logo beside the name on a phone"
  asChild
  globals={PHONE_VIEWPORT}
  play={async ({ canvasElement }) => {
    await tilesSettle(canvasElement);
  }}
>
  {@render besideNames(MISSING_LOGO)}
</Story>
<Story
  name="Logo over its tile"
  asChild
  play={async ({ canvasElement }) => {
    await waitFor(() => {
      for (const tile of canvasElement.querySelectorAll("[data-face]")) {
        expect(tile.querySelector("img")?.getAttribute("alt")).toBe("");
        expect(tile.textContent?.trim()).toBe("");
      }
    });
  }}
>
  {@render besideNames(LOGO)}
</Story>
<Story name="Logo over its tile on a phone" asChild globals={PHONE_VIEWPORT}>
  {@render besideNames(LOGO)}
</Story>
