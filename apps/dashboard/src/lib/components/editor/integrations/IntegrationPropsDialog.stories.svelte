<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import IntegrationPropsDialogStoryHarness from "./IntegrationPropsDialogStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Editor/Integration block props",
    component: IntegrationPropsDialogStoryHarness,
    parameters: { layout: "fullscreen" },
  });

  const SCHEMA = {
    $defs: {
      Audience: {
        anyOf: [
          { const: "everyone", title: "Everyone" },
          { const: "admins", title: "Circle admins" },
        ],
      },
    },
    type: "object",
    properties: {
      question: { type: "string", title: "Question", description: "What should people vote on?" },
      audience: { $ref: "#/$defs/Audience", title: "Who can vote" },
      days: { type: "integer", title: "Days to decide" },
      anonymous: { type: "boolean", title: "Hide who voted", default: false },
    },
    required: ["question", "audience"],
  };

  const OPTIONAL_SCHEMA = {
    type: "object",
    properties: {
      note: { type: "string", title: "Note", maxLength: 2000 },
      pinned: { type: "boolean", title: "Pin to the top" },
    },
    required: [],
  };

  const RECURSIVE_SCHEMA = {
    $defs: { Step: { type: "object", properties: { next: { $ref: "#/$defs/Step" } } } },
    type: "object",
    properties: { first: { $ref: "#/$defs/Step" } },
    required: ["first"],
  };

  const submit = async () => {
    const body = within(document.body);

    await userEvent.type(await body.findByLabelText("Question"), "Ship web 4211?");
    await userEvent.click(body.getByRole("button", { name: "Add block" }));
  };
</script>

<Story name="Populated" args={{ schema: SCHEMA, outcome: "inserted" }} />

<Story name="All optional" args={{ schema: OPTIONAL_SCHEMA, outcome: "inserted" }} />

<Story
  name="Long block title"
  args={{
    schema: OPTIONAL_SCHEMA,
    outcome: "inserted",
    blockTitle: "Quarterly planning go or no go with a staged rollout and a regional canary",
  }}
/>

<Story
  name="Submitting"
  args={{ schema: SCHEMA, outcome: "pending" }}
  play={async () => {
    const body = within(document.body);

    await userEvent.type(await body.findByLabelText("Question"), "Ship web 4211?");
    await userEvent.click(body.getByRole("button", { name: "Add block" }));
    await expect(body.getByRole("button", { name: "Add block" })).toBeInTheDocument();
  }}
/>

<Story
  name="Missing required"
  args={{ schema: SCHEMA, outcome: "inserted" }}
  play={async () => {
    const body = within(document.body);

    await userEvent.click(await body.findByRole("button", { name: "Add block" }));
    await expect(await body.findAllByText("Fill this in")).not.toHaveLength(0);
  }}
/>

<Story name="App unavailable" args={{ schema: SCHEMA, outcome: "failed" }} play={submit} />

<Story name="Rejected by the app" args={{ schema: SCHEMA, outcome: "invalid" }} play={submit} />

<Story
  name="Settings can't be shown"
  args={{ schema: RECURSIVE_SCHEMA, outcome: "inserted" }}
  play={async () => {
    const body = within(document.body);

    const notice = await body.findByText("This block's settings can't be shown.");

    await waitFor(() => expect(notice).toBeVisible());
    await expect(body.queryByRole("button", { name: "Add block" })).toBeNull();
    await userEvent.click(body.getByRole("button", { name: "Close" }));
    await expect(await body.findByText("dismissed")).toBeInTheDocument();
  }}
/>
