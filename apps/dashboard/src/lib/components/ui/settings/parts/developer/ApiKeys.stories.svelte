<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ApiKeys from "./ApiKeys.svelte";
  import ApiKeysPlayground from "./ApiKeysPlayground.svelte";
  import { STORY_API_KEYS, STORY_INACTIVE_API_KEYS } from "./apiKeysStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/API keys",
    parameters: { layout: "fullscreen" },
  });

  const phone = { viewport: { value: "mobile1", isRotated: false } };
  const light = { darkMode: { current: "light" } };

  const showsActiveKeysOnly = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const list = await canvas.findByRole("list", { name: m.settings_user_nav_api_keys() });

    await expect(within(list).getAllByRole("listitem")).toHaveLength(4);
    await expect(canvas.queryByText("Old Zapier hook")).toBeNull();
  };

  const offersDelete = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);

    await userEvent.click(
      await canvas.findByRole("button", {
        name: m.common_a11y_actions_for({ name: "Old Zapier hook" }),
      }),
    );
    await expect(
      await body.findByRole("menuitem", { name: m.settings_user_api_keys_delete_key() }),
    ).toBeVisible();
    await expect(canvas.queryByText("Deleted billing sync")).toBeNull();
  };

  const deletesRevokedKey = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);

    await userEvent.click(
      await canvas.findByRole("button", {
        name: m.common_a11y_actions_for({ name: "Old Zapier hook" }),
      }),
    );
    await userEvent.click(
      await body.findByRole("menuitem", { name: m.settings_user_api_keys_delete_key() }),
    );
    await userEvent.click(
      await body.findByRole("button", { name: m.settings_user_api_keys_delete_key() }),
    );
    await waitFor(() => expect(canvas.queryByText("Old Zapier hook")).toBeNull());
  };
</script>

<Story name="Active keys" play={showsActiveKeysOnly}>
  <ApiKeysPlayground keys={STORY_API_KEYS}>
    <ApiKeys />
  </ApiKeysPlayground>
</Story>

<Story name="Active keys, light" parameters={light}>
  <ApiKeysPlayground keys={STORY_API_KEYS}>
    <ApiKeys />
  </ApiKeysPlayground>
</Story>

<Story name="All keys" play={offersDelete}>
  <ApiKeysPlayground keys={STORY_API_KEYS} params={{ status: "all" }}>
    <ApiKeys />
  </ApiKeysPlayground>
</Story>

<Story name="Deleting a revoked key" play={deletesRevokedKey}>
  <ApiKeysPlayground keys={STORY_API_KEYS} params={{ status: "revoked" }}>
    <ApiKeys />
  </ApiKeysPlayground>
</Story>

<Story name="Revoked keys">
  <ApiKeysPlayground keys={STORY_API_KEYS} params={{ status: "revoked" }}>
    <ApiKeys />
  </ApiKeysPlayground>
</Story>

<Story name="Read and write keys">
  <ApiKeysPlayground keys={STORY_API_KEYS} params={{ status: "all", access: "readWrite" }}>
    <ApiKeys />
  </ApiKeysPlayground>
</Story>

<Story name="Only inactive keys">
  <ApiKeysPlayground keys={STORY_INACTIVE_API_KEYS}>
    <ApiKeys />
  </ApiKeysPlayground>
</Story>

<Story name="Search with no matches">
  <ApiKeysPlayground keys={STORY_API_KEYS} params={{ q: "billing" }}>
    <ApiKeys />
  </ApiKeysPlayground>
</Story>

<Story name="Empty">
  <ApiKeysPlayground keys={[]}>
    <ApiKeys />
  </ApiKeysPlayground>
</Story>

<Story name="Loading">
  <ApiKeysPlayground keys="loading">
    <ApiKeys />
  </ApiKeysPlayground>
</Story>

<Story name="Error">
  <ApiKeysPlayground keys="error">
    <ApiKeys />
  </ApiKeysPlayground>
</Story>

<Story name="Phone" globals={phone}>
  <ApiKeysPlayground keys={STORY_API_KEYS} params={{ status: "all" }}>
    <ApiKeys />
  </ApiKeysPlayground>
</Story>
