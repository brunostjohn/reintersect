<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import DecisionResourcesPlayground from "./DecisionResourcesPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Decisions/Decision resources",
    parameters: { layout: "fullscreen" },
  });

  const CITED_ISSUE = {
    provider: "Linear" as const,
    externalRef: "linear:issue:PLT-418",
    url: "https://linear.app/reintersect/issue/PLT-418",
    title: "Write the manual replica reset runbook",
    statements: [
      {
        text: "Document the manual reset path this sprint.",
        quote: "Keep the reset instructions in the runbook.",
      },
      {
        text: "Link the runbook from the incident checklist.",
        quote: "Keep the reset instructions in the runbook.",
      },
    ],
    state: "In Progress",
    stateType: "started",
    stateColor: "#f2c94c",
  };

  const CITED_PULL_REQUEST = {
    provider: "Github" as const,
    externalRef: "github:pr:reintersect/dashboard#1612",
    url: "https://github.com/reintersect/dashboard/pull/1612",
    title: "Keep the replica lag alarm under two minutes",
    statements: [
      { text: "Keep the lag alarm under two minutes.", quote: "Page after two minutes of lag." },
    ],
    state: "open",
  };

  const SHARED_NOTE = {
    provider: "Granola" as const,
    externalRef: "granola:note:7f3c2a",
    url: "https://notes.granola.ai/d/7f3c2a",
    title: "Replication incident retro",
  };

  const UNSYNCED_PROJECT = {
    provider: "Linear" as const,
    externalRef: "linear:project:b41f0c9e7731",
    url: "https://linear.app/reintersect/project/search-b41f0c9e7731",
    title: "Linear project b41f0c9e7731",
    synced: false,
    unavailableReason: "pending",
  };

  const MANY = Array.from({ length: 10 }, (_, index) => ({
    provider: "Linear" as const,
    externalRef: `linear:issue:PLT-${500 + index}`,
    url: `https://linear.app/reintersect/issue/PLT-${500 + index}`,
    title: `Follow-up ${index + 1} from the replication retro`,
    citationCount: index < 4 ? 1 : 0,
  }));
</script>

<Story
  name="Cited and referenced"
  args={{ resources: [CITED_ISSUE, CITED_PULL_REQUEST, SHARED_NOTE, UNSYNCED_PROJECT] }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByText("Resources (4)")).toBeVisible();
    await expect(canvas.getAllByTestId("postResourceRow")).toHaveLength(4);
    await expect(canvas.getAllByText("Cited")).toHaveLength(2);
    await expect(canvas.getAllByText("Referenced")).toHaveLength(2);
  }}
>
  {#snippet template(args)}
    <DecisionResourcesPlayground {...args} />
  {/snippet}
</Story>

<Story
  name="Collapsed when long"
  args={{ resources: MANY }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByText("Resources (10)")).toBeVisible();
    await expect(canvas.queryAllByTestId("postResourceRow")).toHaveLength(0);
  }}
>
  {#snippet template(args)}
    <DecisionResourcesPlayground {...args} />
  {/snippet}
</Story>

<Story
  name="Empty"
  args={{ resources: [] }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.queryByTestId("decisionResourcesBlock")).toBeNull();
  }}
>
  {#snippet template(args)}
    <DecisionResourcesPlayground {...args} />
  {/snippet}
</Story>

<Story
  name="Cited from a partial source"
  args={{ resources: [{ ...CITED_ISSUE, coverage: "partial" }] }}
>
  {#snippet template(args)}
    <DecisionResourcesPlayground {...args} />
  {/snippet}
</Story>

<Story name="Referenced only" args={{ resources: [SHARED_NOTE] }}>
  {#snippet template(args)}
    <DecisionResourcesPlayground {...args} />
  {/snippet}
</Story>

<Story
  name="Unavailable sources"
  args={{ resources: ["gone", "disconnected", "provider_error", "empty", "budget", "unsupported", "pending"].map((unavailableReason, index) => ({ ...SHARED_NOTE, externalRef: `granola:note:unavailable-${index}`, unavailableReason })) }}
>
  {#snippet template(args)}
    <DecisionResourcesPlayground {...args} />
  {/snippet}
</Story>

<Story
  name="Web page"
  args={{ resources: [{ provider: "Web", externalRef: "web:https://example.com/runbook", url: "https://example.com/runbook", title: "Replica recovery runbook", statements: [{ text: "Pause writes before resetting the replica.", quote: "Pause writes before reset." }] }] }}
>
  {#snippet template(args)}
    <DecisionResourcesPlayground {...args} />
  {/snippet}
</Story>

<Story name="Interactive citations" args={{ resources: [CITED_ISSUE], interactive: true }}>
  {#snippet template(args)}
    <DecisionResourcesPlayground {...args} />
  {/snippet}
</Story>

<Story name="Historical citations" args={{ resources: [{ ...CITED_ISSUE, coverage: null }] }}>
  {#snippet template(args)}
    <DecisionResourcesPlayground {...args} />
  {/snippet}
</Story>

<Story name="Source metadata loading" args={{ resources: [UNSYNCED_PROJECT] }}>
  {#snippet template(args)}
    <DecisionResourcesPlayground {...args} />
  {/snippet}
</Story>

<Story
  name="Supporting statements unavailable"
  args={{ resources: [{ ...CITED_ISSUE, statements: [], citationCount: 1 }] }}
>
  {#snippet template(args)}
    <DecisionResourcesPlayground {...args} />
  {/snippet}
</Story>

<Story
  name="Cited statements flyout"
  args={{ resources: [CITED_ISSUE], interactive: true }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const trigger = canvas.getByRole("button", { name: "Show supported statements" });
    await userEvent.click(trigger);
    const dialog = within(canvasElement.ownerDocument.body).getByRole("dialog", {
      name: "Supported statements",
    });

    const expectInViewport = () => {
      const current = within(canvasElement.ownerDocument.body).getByRole("dialog", {
        name: "Supported statements",
      });
      const bounds = current.getBoundingClientRect();
      const viewport = canvasElement.ownerDocument.documentElement;

      expect(bounds.width).toBeGreaterThan(0);
      expect(bounds.height).toBeGreaterThan(0);
      expect(bounds.top).toBeGreaterThanOrEqual(0);
      expect(bounds.left).toBeGreaterThanOrEqual(0);
      expect(bounds.right).toBeLessThanOrEqual(viewport.clientWidth);
      expect(bounds.bottom).toBeLessThanOrEqual(viewport.clientHeight);
    };

    await waitFor(expectInViewport);
    await expect(within(dialog).getAllByRole("button")).toHaveLength(2);
    await expect(within(dialog).getByText("2 statements")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
    await userEvent.keyboard("{Enter}");
    await waitFor(expectInViewport);
  }}
>
  {#snippet template(args)}
    <DecisionResourcesPlayground {...args} />
  {/snippet}
</Story>
