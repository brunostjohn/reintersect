<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerAccount from "./ViewerAccount.svelte";
  import { STORY_HREF } from "./viewerStoryFixtures";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Signed in",
    component: ViewerAccount,
  });
</script>

<Story
  asChild
  name="Slack"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const form = canvas.getByTestId("connect-viewer-account");
    await expect(form).toHaveTextContent("Signed in as Aaron Boodman");
    await expect(form).toHaveAttribute("method", "POST");
    await expect(canvas.getByRole("button", { name: "Sign out" })).toHaveAttribute(
      "type",
      "submit",
    );
  }}
>
  <div class="bg-background p-4">
    <ViewerAccount
      account={{ displayName: "Aaron Boodman", provider: "slack", signOutAction: STORY_HREF }}
    />
  </div>
</Story>

<Story asChild name="Discord">
  <div class="bg-background p-4">
    <ViewerAccount
      account={{ displayName: "mara.quinn", provider: "discord", signOutAction: STORY_HREF }}
    />
  </div>
</Story>

<Story asChild name="Long name on a phone" globals={PHONE_VIEWPORT}>
  <div class="bg-background p-4">
    <ViewerAccount
      account={{
        displayName: "Maximiliana Alexandrovna Konstantinopoulou-Whitfield",
        provider: "slack",
        signOutAction: STORY_HREF,
      }}
      class="justify-end"
    />
  </div>
</Story>

<Story
  asChild
  name="Very tight width keeps the glyph, name and Sign out"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const form = canvas.getByTestId("connect-viewer-account");
    await expect(canvas.getByText("Signed in as")).not.toBeVisible();
    await expect(canvas.getByRole("button", { name: "Sign out" })).toBeVisible();
    await expect(form).toHaveTextContent("Signed in as Maximiliana Alexandrovna");
    await expect(form.getBoundingClientRect().height).toBeLessThanOrEqual(32);
  }}
>
  <div class="w-48 bg-background p-4">
    <ViewerAccount
      account={{
        displayName: "Maximiliana Alexandrovna Konstantinopoulou-Whitfield",
        provider: "discord",
        signOutAction: STORY_HREF,
      }}
    />
  </div>
</Story>
