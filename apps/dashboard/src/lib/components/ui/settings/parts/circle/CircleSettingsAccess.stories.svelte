<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import CircleAccessPlayground from "./CircleAccessPlayground.svelte";
  import CircleSettingsSkeleton from "./CircleSettingsSkeleton.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle access",
    component: CircleAccessPlayground,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const CIRCLE = {
    kind: "chat",
    external: false,
    visibility: "public",
    joinPolicy: "open",
  } as const;
  const PRIVATE_CIRCLE = { ...CIRCLE, visibility: "private" } as const;
  const EVERYONE_CIRCLE = { ...CIRCLE, joinPolicy: "everyone" } as const;

  const turnOnJoining = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const toggle = await waitFor(() =>
      canvas.getByRole("switch", { name: m.settings_circle_access_join_label() }),
    );

    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await userEvent.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "true"));
  };

  const everyoneLine = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() => canvas.getByText(m.settings_circle_access_everyone_description()));
    await expect(canvas.queryByRole("switch")).toBeNull();
    await expect(canvas.queryByRole("combobox")).toBeNull();
  };
</script>

<Story name="New members don't join yet" play={turnOnJoining} />
<Story name="New members join this circle" args={{ access: "default" }} />
<Story name="Everyone's circle" args={{ access: "everyone" }} play={everyoneLine} />
<Story name="Private circle has no joining toggle" args={{ access: "private" }} />
<Story name="Member without admin rights" args={{ access: "member" }} />
<Story name="Everyone's circle on a phone" args={{ access: "everyone" }} globals={PHONE} />
<Story name="Loading" asChild>
  <div class="min-h-screen bg-background text-foreground">
    <CircleSettingsSkeleton variant="access" circle={CIRCLE} />
  </div>
</Story>
<Story name="Loading a private circle" asChild>
  <div class="min-h-screen bg-background text-foreground">
    <CircleSettingsSkeleton variant="access" circle={PRIVATE_CIRCLE} />
  </div>
</Story>
<Story name="Loading everyone's circle" asChild>
  <div class="min-h-screen bg-background text-foreground">
    <CircleSettingsSkeleton variant="access" circle={EVERYONE_CIRCLE} />
  </div>
</Story>
