<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import AgentsAllPage from "./AgentsAllPage.svelte";
  import AgentsAllPagePlayground from "./AgentsAllPagePlayground.svelte";
  import { AWAITING_APPROVAL_ROWS, MANY_ROWS, POPULATED_ROWS } from "./agentsAllStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/All conversations",
    parameters: { layout: "fullscreen" },
  });

  const phone = { viewport: { value: "mobile2", isRotated: false } };
  const light = { darkMode: { current: "light" } };

  const PINNED_IDS = ["chat-billing", "chat-hiring"];

  const showsPins = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByRole("link", { name: "Migration plan for the billing tables" });
    await waitFor(() =>
      expect(canvas.getAllByLabelText(m.agents_pinned())).toHaveLength(PINNED_IDS.length),
    );
  };

  const showsOutcomes = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await expect(
      await canvas.findByRole("link", { name: "Migration plan for the billing tables" }),
    ).toBeVisible();
    await expect(canvas.getByText("Opened PR #1712 in reintersect/reintersect")).toBeVisible();
    await expect(
      canvas.getAllByRole("button", { name: m.common_a11y_conversation_actions() })[0],
    ).toBeVisible();
  };
</script>

<Story name="Dark" play={showsOutcomes}>
  <AgentsAllPagePlayground rows={POPULATED_ROWS}>
    <AgentsAllPage />
  </AgentsAllPagePlayground>
</Story>

<Story name="Pinned chats" play={showsPins}>
  <AgentsAllPagePlayground rows={POPULATED_ROWS} pinnedIds={PINNED_IDS}>
    <AgentsAllPage />
  </AgentsAllPagePlayground>
</Story>

<Story name="Light" parameters={light} play={showsOutcomes}>
  <AgentsAllPagePlayground rows={POPULATED_ROWS}>
    <AgentsAllPage />
  </AgentsAllPagePlayground>
</Story>

<Story name="Phone" globals={phone} play={showsOutcomes}>
  <AgentsAllPagePlayground rows={POPULATED_ROWS}>
    <AgentsAllPage />
  </AgentsAllPagePlayground>
</Story>

<Story
  name="Phone actions drawer"
  globals={phone}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    const [actions] = await canvas.findAllByRole("button", {
      name: m.common_a11y_conversation_actions(),
    });

    await waitFor(() => expect(actions).toBeEnabled());
    await userEvent.click(actions);
    await waitFor(() =>
      expect(
        body.getByRole("dialog", { name: m.common_a11y_conversation_actions() }),
      ).toBeVisible(),
    );
    await expect(body.queryByRole("menu")).toBeNull();
  }}
>
  <AgentsAllPagePlayground rows={POPULATED_ROWS}>
    <AgentsAllPage />
  </AgentsAllPagePlayground>
</Story>

<Story
  name="Waiting for approval"
  play={async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(m.common_status_waiting_for_approval(), {
        selector: "[data-agent-outcome]",
      }),
    ).toBeVisible();
  }}
>
  <AgentsAllPagePlayground rows={AWAITING_APPROVAL_ROWS}>
    <AgentsAllPage />
  </AgentsAllPagePlayground>
</Story>

<Story
  name="Filter menu"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);

    await userEvent.click(
      await canvas.findByRole("button", {
        name: m.agents_all_filter_trigger({ filter: m.common_labels_all() }),
      }),
    );
    await waitFor(() =>
      expect(body.getByRole("menuitemradio", { name: /^Failed 2/ })).toBeVisible(),
    );
    await userEvent.click(body.getByRole("menuitemradio", { name: /^Archived/ }));
    await expect(
      await canvas.findByRole("link", { name: "Spike: local-first sync for the mobile app" }),
    ).toBeVisible();
  }}
>
  <AgentsAllPagePlayground rows={POPULATED_ROWS}>
    <AgentsAllPage />
  </AgentsAllPagePlayground>
</Story>

<Story
  name="Empty"
  play={async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(m.agents_list_empty_title()),
    ).toBeVisible();
  }}
>
  <AgentsAllPagePlayground rows={[]}>
    <AgentsAllPage />
  </AgentsAllPagePlayground>
</Story>

<Story name="Loading">
  <AgentsAllPagePlayground rows="loading">
    <AgentsAllPage />
  </AgentsAllPagePlayground>
</Story>

<Story
  name="Error"
  play={async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("button", { name: m.common_actions_try_again() }),
    ).toBeVisible();
  }}
>
  <AgentsAllPagePlayground rows="error">
    <AgentsAllPage />
  </AgentsAllPagePlayground>
</Story>

<Story
  name="Many rows, 200"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByRole("link", { name: "Triage the overnight Sentry errors (1)" });

    const rendered = canvas.getAllByRole("button", {
      name: m.common_a11y_conversation_actions(),
    }).length;

    await expect(rendered).toBeGreaterThan(0);
    await expect(rendered).toBeLessThan(200);
  }}
>
  <AgentsAllPagePlayground rows={MANY_ROWS}>
    <AgentsAllPage />
  </AgentsAllPagePlayground>
</Story>
