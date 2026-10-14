<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import CircleCardPlayground from "./CircleCardPlayground.svelte";
  import { STORY_ABOUT_SLUG } from "./circleAboutStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle about/Circle hover card",
    component: CircleCardPlayground,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const card = () =>
    document.querySelector<HTMLElement>(`[data-circle-card="${STORY_ABOUT_SLUG}"]`);

  const showsAction =
    (action: "open" | "join") =>
    async ({ canvasElement }: PlayContext) => {
      await waitFor(() =>
        expect(canvasElement.querySelector(`[data-circle-card-action="${action}"]`)).not.toBeNull(),
      );
    };

  const hidesBrokenBanner = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-circle-card-body]")).not.toBeNull(),
    );
    await waitFor(() => expect(canvasElement.querySelector("[data-circle-banner]")).toBeNull(), {
      timeout: 4000,
    });
  };

  const capsALargeCount = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(
        within(canvasElement).getByText(m.circle_about_members_capped({ count: 99 })),
      ).toBeVisible(),
    );
  };

  const opensAfterHover = async ({ canvasElement }: PlayContext) => {
    const link = within(canvasElement).getByRole("link", { name: "🚀 Launch" });

    await expect(link).toHaveAttribute("href", `/circles/${STORY_ABOUT_SLUG}`);

    await userEvent.hover(link);
    await expect(card()).toBeNull();
    await waitFor(() => expect(card()).not.toBeNull(), { timeout: 2000 });
    await expect(
      within(card() ?? document.body).getByRole("link", { name: m.common_actions_open() }),
    ).toHaveAttribute("href", `/circles/${STORY_ABOUT_SLUG}`);

    await userEvent.unhover(link);
    await waitFor(() => expect(card()).toBeNull(), { timeout: 2000 });
  };
</script>

<Story name="Loading, dark" args={{ theme: "dark", state: "loading" }} />

<Story
  name="Populated, dark"
  args={{ theme: "dark", state: "populated" }}
  play={showsAction("open")}
/>

<Story
  name="Populated, light"
  args={{ theme: "light", state: "populated" }}
  play={showsAction("open")}
/>

<Story
  name="Join a public circle, dark"
  args={{ theme: "dark", role: "peeking" }}
  play={showsAction("join")}
/>

<Story name="Private, light" args={{ theme: "light", visibility: "private", banner: "none" }} />

<Story name="Long description, dark" args={{ theme: "dark", longDescription: true }} />

<Story
  name="More than 99 members, dark"
  args={{ theme: "dark", crowd: true }}
  play={capsALargeCount}
/>

<Story name="Empty, dark" args={{ theme: "dark", state: "empty", banner: "none" }} />

<Story name="Empty, light" args={{ theme: "light", state: "empty", banner: "none" }} />

<Story
  name="Error, banner fails to load, dark"
  args={{ theme: "dark", banner: "broken" }}
  play={hidesBrokenBanner}
/>

<Story name="Phone, dark" args={{ theme: "dark" }} globals={PHONE} />

<Story name="Phone, light" args={{ theme: "light", role: "peeking" }} globals={PHONE} />

<Story
  name="Opens after hovering a circle link"
  args={{ theme: "dark", mode: "trigger" }}
  play={opensAfterHover}
/>
