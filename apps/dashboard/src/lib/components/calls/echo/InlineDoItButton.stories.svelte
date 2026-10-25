<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import InlineDoItButtonPlayground from "./InlineDoItButtonPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Inline Do it",
    component: InlineDoItButtonPlayground,
    parameters: { layout: "fullscreen" },
  });

  const press = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(await within(canvasElement).findByRole("button", { name: /do it/i }));
  };
</script>

<Story name="Next step, ready" args={{ outcome: "start" }} />

<Story name="Next step, starting" args={{ outcome: "pending" }} play={press} />

<Story name="Next step, started" args={{ outcome: "start" }} play={press} />

<Story name="Next step, couldn't start" args={{ outcome: "fail" }} play={press} />

<Story name="Next step, someone else's agent took it" args={{ outcome: "taken" }} play={press} />

<Story name="Next step, no model connected" args={{ outcome: "blocked" }} />

<Story name="Memo item, ready" args={{ outcome: "start", surface: "memo" }} />

<Story name="Memo item, started" args={{ outcome: "start", surface: "memo" }} play={press} />

<Story name="Memo item, no model connected" args={{ outcome: "blocked", surface: "memo" }} />
