<script module lang="ts">
  import type { FaceStackSize, ViewAuthor } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import ViewerAvatar from "./ViewerAvatar.svelte";
  import ViewerFaceStack from "./ViewerFaceStack.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import { AARON, MARA } from "./viewerStoryFixtures";

  const { Story } = defineMeta({
    title: "Connect/Viewer/Face stack",
    component: ViewerFaceStack,
    parameters: { layout: "fullscreen" },
  });

  const PHOTO = `data:image/svg+xml;utf8,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#334155"/><circle cx="48" cy="38" r="18" fill="#fde68a"/><rect x="18" y="62" width="60" height="40" rx="30" fill="#fde68a"/></svg>',
  )}`;

  const PEOPLE: ReadonlyArray<ViewAuthor> = [
    { ...MARA, id: "actor_bruno", name: "Bruno St John", avatarUrl: PHOTO },
    { ...MARA, id: "actor_ada", name: "Ada Park" },
    { ...AARON, id: "actor_matt", name: "Matt Wonlaw" },
    {
      ...AARON,
      id: "actor_erik",
      name: "Erik Arvidsson",
      avatarUrl: "https://invalid.example/a.png",
    },
    { ...MARA, id: "actor_lena", name: "Lena Ortiz" },
    { ...MARA, id: "actor_sam", name: "Sam Reyes" },
  ];

  const SIZES: ReadonlyArray<FaceStackSize> = ["xs", "sm", "md"];

  const SURFACES = ["bg-background", "bg-card", "bg-muted"];

  const stacksSettle = (canvasElement: HTMLElement) =>
    waitFor(() => {
      const overflow = canvasElement.querySelectorAll("[data-face-overflow]");

      expect(overflow.length).toBeGreaterThan(0);
      for (const chip of overflow) expect(chip.textContent?.trim()).toBe("+2");
      for (const slot of canvasElement.querySelectorAll("[data-face-slot]")) {
        const face = slot.firstElementChild;

        expect(face?.querySelectorAll("img").length ?? 0).toBeLessThanOrEqual(1);
      }
    });
</script>

{#snippet stacks()}
  <ViewerStoryFrame>
    <div class="flex flex-col gap-3">
      {#each SURFACES as surface (surface)}
        <div class="flex flex-col gap-3 rounded-xl border border-border p-4 {surface}">
          {#each SIZES as size (size)}
            <div class="flex items-center gap-1.5">
              <ViewerFaceStack faces={PEOPLE} keyOf={({ id }) => id} {size} limit={4} showOverflow>
                {#snippet face(person, slot)}
                  <ViewerAvatar author={person} sizes={slot.sizes} class={slot.class} />
                {/snippet}
              </ViewerFaceStack>
              <p class="text-sm text-muted-foreground">
                {m.connect_viewer_reply_count({ count: 12 })}
              </p>
            </div>
          {/each}
        </div>
      {/each}
    </div>
  </ViewerStoryFrame>
{/snippet}

<Story
  name="Reply faces stack"
  asChild
  parameters={{ darkMode: { current: "light" } }}
  play={async ({ canvasElement }) => {
    await stacksSettle(canvasElement);
  }}
>
  {@render stacks()}
</Story>

<Story
  name="Reply faces stack (dark)"
  asChild
  parameters={{ darkMode: { current: "dark" } }}
  play={async ({ canvasElement }) => {
    await stacksSettle(canvasElement);
  }}
>
  <div class="dark">{@render stacks()}</div>
</Story>
