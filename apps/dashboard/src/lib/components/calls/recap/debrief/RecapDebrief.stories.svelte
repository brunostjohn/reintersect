<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import CircleWritableStoryFrame from "$lib/components/connect/CircleWritableStoryFrame.svelte";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import DebriefKeepStatesPlayground from "./DebriefKeepStatesPlayground.svelte";
  import RecapDebriefPlayground from "./RecapDebriefPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Recap debrief",
    component: RecapDebriefPlayground,
    parameters: {
      layout: "fullscreen",
      viewport: {
        options: {
          phone390: {
            name: "Phone 390 x 844",
            styles: { width: "390px", height: "844px" },
            type: "mobile",
          },
        },
      },
      docs: {
        description: {
          component:
            "The members-only annotated recap: an opening note from memory after the overview that says who can see it, a ruled memory note under the items memory knows more about (offer terms, claims, next steps) with its sources and time chips on a meta line, and promises still open from earlier calls merged into Next steps with their origin call. Guests and share links never see it.",
        },
      },
    },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const PHONE_390 = { viewport: { value: "phone390", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };
</script>

<Story name="Full layer on a vendor call" asChild>
  <AvatarDataStoryProvider><RecapDebriefPlayground fixture="vendor" /></AvatarDataStoryProvider>
</Story>

<Story name="Carried rows only" asChild>
  <AvatarDataStoryProvider>
    <RecapDebriefPlayground fixture="carriedOnly" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Recurring sync with a continuity lede" asChild>
  <AvatarDataStoryProvider>
    <RecapDebriefPlayground fixture="continuity" />
  </AvatarDataStoryProvider>
</Story>

<Story
  name="Carried promise from a guessed voice"
  asChild
  play={async ({ canvasElement }) => {
    const owner = await within(canvasElement).findByText(
      m.calls_recap_voice_probably({ name: "Sam Okafor" }),
    );

    await expect(owner.closest("[data-debrief-carried-probable]")).not.toBeNull();
    await expect(canvasElement.querySelectorAll("[data-debrief-carried-probable]")).toHaveLength(1);
  }}
>
  <AvatarDataStoryProvider>
    <RecapDebriefPlayground fixture="guessedVoice" />
  </AvatarDataStoryProvider>
</Story>

<Story name="No debrief" asChild>
  <AvatarDataStoryProvider><RecapDebriefPlayground fixture={null} /></AvatarDataStoryProvider>
</Story>

<Story name="Stale debrief is hidden" asChild>
  <AvatarDataStoryProvider>
    <RecapDebriefPlayground fixture="vendor" stale />
  </AvatarDataStoryProvider>
</Story>

<Story
  name="Read-only connected copy"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(
      await canvas.findByText(m.calls_recap_debrief_carried_heading({ noun: "meeting" })),
    ).toBeTruthy();
    await expect(
      canvas.queryByRole("button", { name: m.calls_recap_debrief_they_sent_it() }),
    ).toBeNull();
  }}
>
  <AvatarDataStoryProvider>
    <CircleWritableStoryFrame writable={false}>
      <RecapDebriefPlayground fixture="vendor" readOnly />
    </CircleWritableStoryFrame>
  </AvatarDataStoryProvider>
</Story>

<Story name="They sent it states" asChild>
  <DebriefKeepStatesPlayground />
</Story>

<Story name="They sent it fails" asChild>
  <AvatarDataStoryProvider>
    <RecapDebriefPlayground fixture="vendor" keep="failed" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Draft a follow-up" asChild>
  <AvatarDataStoryProvider>
    <RecapDebriefPlayground fixture="vendor" followUp="idle" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Drafting a follow-up" asChild>
  <AvatarDataStoryProvider>
    <RecapDebriefPlayground fixture="vendor" followUp="pending" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Phone, full layer" asChild globals={PHONE}>
  <AvatarDataStoryProvider>
    <RecapDebriefPlayground fixture="vendor" followUp="idle" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Light mode, full layer" asChild parameters={LIGHT}>
  <AvatarDataStoryProvider><RecapDebriefPlayground fixture="vendor" /></AvatarDataStoryProvider>
</Story>

<Story name="Phone 390, full layer" asChild globals={PHONE_390}>
  <AvatarDataStoryProvider><RecapDebriefPlayground fixture="vendor" /></AvatarDataStoryProvider>
</Story>

<Story name="Phone, carried rows only" asChild globals={PHONE}>
  <AvatarDataStoryProvider>
    <RecapDebriefPlayground fixture="carriedOnly" />
  </AvatarDataStoryProvider>
</Story>
