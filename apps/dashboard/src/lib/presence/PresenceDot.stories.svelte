<script module lang="ts">
  import type { MemberPresence } from "@reintersect/effect/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import { PRESENCE_CHOICE_LABELS } from "./memberStatus";
  import PresenceDotPlayground, {
    PRESENCE_STORY_PEOPLE,
    PRESENCE_STORY_SIZES,
    PRESENCE_STORY_SURFACES,
    PRESENCE_STORY_VARIANT_SIZES,
  } from "./PresenceDotPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/UI/Presence dot",
    component: PresenceDotPlayground,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  type VisiblePresence = Exclude<MemberPresence, "offline">;

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const AVATAR_COUNT =
    PRESENCE_STORY_SIZES.length * PRESENCE_STORY_PEOPLE.length * PRESENCE_STORY_SURFACES.length;
  const VARIANT_AVATAR_COUNT =
    PRESENCE_STORY_VARIANT_SIZES.length *
    PRESENCE_STORY_PEOPLE.length *
    PRESENCE_STORY_SURFACES.length;

  const dotsOf = (canvasElement: HTMLElement, presence: VisiblePresence) =>
    within(canvasElement).queryAllByRole("img", { name: PRESENCE_CHOICE_LABELS[presence] });

  const allDots = (canvasElement: HTMLElement) =>
    Array.from(canvasElement.querySelectorAll<HTMLElement>("[data-presence-dot]"));

  const expectCutThroughRing = async (dots: ReadonlyArray<HTMLElement>) => {
    const frames = dots.map((dot) => dot.previousElementSibling);

    await expect(
      frames.every(
        (frame) =>
          frame instanceof HTMLElement &&
          frame.hasAttribute("data-avatar-frame") &&
          getComputedStyle(frame).maskImage.includes("radial-gradient"),
      ),
    ).toBe(true);
    await expect(
      dots.every(
        (dot) => dot.parentElement && getComputedStyle(dot.parentElement).boxShadow === "none",
      ),
    ).toBe(true);
  };

  const expectRingCut =
    (presence: VisiblePresence) =>
    async ({ canvasElement }: PlayContext) => {
      const dots = dotsOf(canvasElement, presence);

      await expect(dots).toHaveLength(AVATAR_COUNT);
      await expectCutThroughRing(dots);
    };

  const expectEveryVariant = async ({ canvasElement }: PlayContext) => {
    for (const presence of ["online", "idle", "dnd"] as const) {
      await expect(dotsOf(canvasElement, presence)).toHaveLength(VARIANT_AVATAR_COUNT);
    }

    await expect(allDots(canvasElement)).toHaveLength(VARIANT_AVATAR_COUNT * 3);
    await expectCutThroughRing(allDots(canvasElement));
  };

  const expectNoDots = async ({ canvasElement }: PlayContext) => {
    await expect(allDots(canvasElement)).toHaveLength(0);
  };
</script>

<Story
  name="Online, dark"
  args={{ presence: "online", theme: "dark" }}
  play={expectRingCut("online")}
/>

<Story
  name="Online, light"
  args={{ presence: "online", theme: "light" }}
  play={expectRingCut("online")}
/>

<Story name="Idle, dark" args={{ presence: "idle", theme: "dark" }} play={expectRingCut("idle")} />

<Story
  name="Idle, light"
  args={{ presence: "idle", theme: "light" }}
  play={expectRingCut("idle")}
/>

<Story
  name="Do not disturb, dark"
  args={{ presence: "dnd", theme: "dark" }}
  play={expectRingCut("dnd")}
/>

<Story
  name="Do not disturb, light"
  args={{ presence: "dnd", theme: "light" }}
  play={expectRingCut("dnd")}
/>

<Story
  name="Every variant, dark"
  args={{ presence: "all", theme: "dark" }}
  play={expectEveryVariant}
/>

<Story
  name="Every variant, light"
  args={{ presence: "all", theme: "light" }}
  play={expectEveryVariant}
/>

<Story
  name="Every variant on a phone"
  args={{ presence: "all", theme: "dark" }}
  globals={PHONE}
  play={expectEveryVariant}
/>

<Story
  name="Every variant, zoomed in, dark"
  args={{ presence: "all", zoomed: true, theme: "dark" }}
/>

<Story
  name="Every variant, zoomed in, light"
  args={{ presence: "all", zoomed: true, theme: "light" }}
/>

<Story name="Online, zoomed in, dark" args={{ presence: "online", zoomed: true, theme: "dark" }} />

<Story
  name="Online, zoomed in, light"
  args={{ presence: "online", zoomed: true, theme: "light" }}
/>

<Story
  name="Online on a phone"
  args={{ presence: "online", theme: "dark" }}
  globals={PHONE}
  play={expectRingCut("online")}
/>

<Story name="Offline" args={{ presence: "offline", theme: "dark" }} play={expectNoDots} />

<Story name="Loading avatar" args={{ presence: "all", loading: true, theme: "dark" }} />

<Story name="Without presence" asChild play={expectNoDots}>
  <AvatarDataStoryProvider>
    <AvatarWrapper
      sizes="40px"
      memberId="member-ada"
      user={{ firstName: "Ada", lastName: "Lovelace", image: null }}
      class="size-10"
      presence
    />
  </AvatarDataStoryProvider>
</Story>
