<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ProactiveAnnotationsPlayground from "./ProactiveAnnotationsPlayground.svelte";
  import ProactivePlayground from "./ProactivePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Machine/Proactive message",
    component: ProactivePlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const markNotUseful = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: "Not useful" }));
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-proactive-fold]")).not.toBeNull(),
    );
  };

  const markUseful = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: "Useful" }));
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-proactive-feedback="helpful"]')).not.toBeNull(),
    );
    await expect(canvasElement.querySelector("[data-proactive-fold]")).toBeNull();
  };

  const hoverSource = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.hover(await within(canvasElement).findByRole("button", { name: /^Mira, / }));
  };

  const unfold = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(
      await canvas.findByRole("button", { name: "Show what Reintersect said" }),
    );
    const sources = await canvas.findByRole("list", { name: "Sources" });
    await waitFor(() => expect(sources).toBeVisible());
  };

  const unfoldRich = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(
      await canvas.findByRole("button", { name: "Show what Reintersect said" }),
    );
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-proactive] [data-chat-body]")).not.toBeNull(),
    );
  };

  const openRunDialog = async (canvasElement: HTMLElement) => {
    const page = within(canvasElement.ownerDocument.body);

    await userEvent.click(
      await within(canvasElement).findByRole("button", {
        name: m.circle_agent_notepad_start_run(),
      }),
    );
    await expect(await page.findByRole("dialog")).toBeVisible();
    await expect(
      await page.findByLabelText(m.circles_action_instructions_label()),
    ).not.toBeEmptyDOMElement();

    return page;
  };

  const openRun = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await openRunDialog(canvasElement);
  };

  const startRunFails = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const page = await openRunDialog(canvasElement);
    const action = await within(page.getByRole("dialog")).findByRole("button", {
      name: m.circles_execute_action(),
    });

    await waitFor(() => expect(action).toBeEnabled());
    await userEvent.click(action);
    await expect(await page.findByText(m.circle_agent_notepad_start_run_failed())).toBeVisible();
  };

  const offerRun = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByRole("button", { name: "Start a run" })).toBeVisible();
    await expect(canvasElement.querySelectorAll("[data-proactive-run]")).toHaveLength(1);
  };
</script>

<Story name="Annotations, dark" asChild>
  <ProactiveAnnotationsPlayground theme="dark" />
</Story>

<Story name="Annotations, light" asChild>
  <ProactiveAnnotationsPlayground theme="light" />
</Story>

<Story name="Annotations, phone" globals={PHONE} asChild>
  <ProactiveAnnotationsPlayground theme="dark" />
</Story>

<Story name="Reopens a decision, dark" args={{ scenario: "reopens", theme: "dark" }} />

<Story name="Reopens a decision, light" args={{ scenario: "reopens", theme: "light" }} />

<Story name="Same topic elsewhere, dark" args={{ scenario: "same_topic", theme: "dark" }} />

<Story name="Same topic elsewhere, light" args={{ scenario: "same_topic", theme: "light" }} />

<Story name="Answers an open question, dark" args={{ scenario: "answerable", theme: "dark" }} />

<Story name="Answers an open question, light" args={{ scenario: "answerable", theme: "light" }} />

<Story name="Stuck loop, dark" args={{ scenario: "stuck", theme: "dark" }} />

<Story name="Stuck loop, light" args={{ scenario: "stuck", theme: "light" }} />

<Story name="Rich text note, dark" args={{ scenario: "follow_up", theme: "dark" }} />

<Story name="Rich text note, light" args={{ scenario: "follow_up", theme: "light" }} />

<Story name="With a reference card, dark" args={{ scenario: "who_knows", theme: "dark" }} />

<Story name="With a reference card, light" args={{ scenario: "who_knows", theme: "light" }} />

<Story name="With a call quote, dark" args={{ scenario: "call_recall", theme: "dark" }} />

<Story name="With a call quote, light" args={{ scenario: "call_recall", theme: "light" }} />

<Story name="With an agent block, dark" args={{ scenario: "stats", theme: "dark" }} />

<Story name="With an agent block, light" args={{ scenario: "stats", theme: "light" }} />

<Story
  name="Triage with a run action, dark"
  args={{ scenario: "triage", theme: "dark" }}
  play={offerRun}
/>

<Story name="Triage with a run action, light" args={{ scenario: "triage", theme: "light" }} />

<Story
  name="Triage run dialog open"
  args={{ scenario: "triage", theme: "dark", run: "ready" }}
  play={openRun}
/>

<Story
  name="Triage run failed to start"
  args={{ scenario: "triage", theme: "dark", run: "fails" }}
  play={startRunFails}
/>

<Story
  name="Triage with a run action, phone"
  args={{ scenario: "triage", theme: "dark" }}
  globals={PHONE}
/>

<Story name="Overlap pointer, dark" args={{ scenario: "overlap", theme: "dark" }} />

<Story name="Overlap pointer, light" args={{ scenario: "overlap", theme: "light" }} />

<Story
  name="Rich note dismissed, dark"
  args={{ scenario: "who_knows", status: "dismissed", theme: "dark" }}
/>

<Story
  name="Rich note dismissed, opened again"
  args={{ scenario: "triage", status: "dismissed", theme: "dark" }}
  play={unfoldRich}
/>

<Story
  name="Rich note marked useful"
  args={{ scenario: "triage", status: "helpful", theme: "dark" }}
/>

<Story name="Every case, dark" args={{ scenario: "all", theme: "dark" }} />

<Story name="Every case, light" args={{ scenario: "all", theme: "light" }} />

<Story name="Every case, phone" args={{ scenario: "all", theme: "dark" }} globals={PHONE} />

<Story name="Every case, narrow" args={{ scenario: "all", theme: "dark", width: "narrow" }} />

<Story name="Source not available yet" args={{ scenario: "unresolved", theme: "dark" }} />

<Story name="Source hovered" args={{ scenario: "answerable", theme: "dark" }} play={hoverSource} />

<Story
  name="Not useful folds it away"
  args={{ scenario: "answerable", theme: "dark" }}
  play={markNotUseful}
/>

<Story name="Dismissed, dark" args={{ scenario: "all", status: "dismissed", theme: "dark" }} />

<Story name="Dismissed, light" args={{ scenario: "all", status: "dismissed", theme: "light" }} />

<Story
  name="Dismissed, phone"
  args={{ scenario: "all", status: "dismissed", theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Dismissed, opened again"
  args={{ scenario: "reopens", status: "dismissed", theme: "dark" }}
  play={unfold}
/>

<Story
  name="Useful keeps it in view"
  args={{ scenario: "answerable", theme: "dark" }}
  play={markUseful}
/>

<Story name="Marked useful" args={{ scenario: "answerable", status: "helpful", theme: "dark" }} />
