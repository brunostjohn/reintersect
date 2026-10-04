<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import CircleWritableStoryFrame from "$lib/components/connect/CircleWritableStoryFrame.svelte";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import RecapDecisionPlayground from "./RecapDecisionPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Recap decision",
    component: RecapDecisionPlayground,
    parameters: {
      layout: "fullscreen",
      docs: {
        description: {
          component:
            "The member recap's Agreed section ends with a quiet line about the conversation's Decision: a link to it, an update when it is older than the call, or a way to make one. Guests and share links never see it.",
        },
      },
    },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const DECISION = {
    title: "Launch the importer on Thursday for ten percent of workspaces",
    href: "#decision-story",
  };

  const expectNoDecisionAction = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findAllByRole("heading", { level: 1 })).not.toHaveLength(0);
    await expect(canvas.queryByRole("button", { name: m.calls_recap_decision_make() })).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: m.calls_recap_decision_update() }),
    ).toBeNull();
  };
</script>

<Story name="Agreed, no decision yet" asChild>
  <AvatarDataStoryProvider>
    <RecapDecisionPlayground decision={{ state: "make", pending: false }} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Agreed, with a current decision" asChild>
  <AvatarDataStoryProvider>
    <RecapDecisionPlayground decision={{ state: "open", ...DECISION }} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Agreed, decision older than the call" asChild>
  <AvatarDataStoryProvider>
    <RecapDecisionPlayground decision={{ state: "update", pending: false, ...DECISION }} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Agreed, decision on its way" asChild>
  <AvatarDataStoryProvider>
    <RecapDecisionPlayground decision={{ state: "update", pending: true, ...DECISION }} />
  </AvatarDataStoryProvider>
</Story>

<Story
  name="Read-only connected copy, decision older than the call"
  asChild
  play={async (context) => {
    await expectNoDecisionAction(context);
    await expect(
      await within(context.canvasElement).findByText(
        m.calls_recap_decision_label({ title: DECISION.title }),
      ),
    ).toBeTruthy();
  }}
>
  <AvatarDataStoryProvider>
    <CircleWritableStoryFrame writable={false}>
      <RecapDecisionPlayground
        readOnly
        decision={{ state: "update", pending: false, ...DECISION }}
      />
    </CircleWritableStoryFrame>
  </AvatarDataStoryProvider>
</Story>

<Story name="Read-only connected copy, no decision yet" asChild play={expectNoDecisionAction}>
  <AvatarDataStoryProvider>
    <CircleWritableStoryFrame writable={false}>
      <RecapDecisionPlayground readOnly decision={{ state: "make", pending: false }} />
    </CircleWritableStoryFrame>
  </AvatarDataStoryProvider>
</Story>

<Story name="Agreed on the guest view" asChild>
  <RecapDecisionPlayground guest />
</Story>

<Story name="Phone, decision older than the call" asChild globals={PHONE}>
  <AvatarDataStoryProvider>
    <RecapDecisionPlayground decision={{ state: "update", pending: false, ...DECISION }} />
  </AvatarDataStoryProvider>
</Story>
