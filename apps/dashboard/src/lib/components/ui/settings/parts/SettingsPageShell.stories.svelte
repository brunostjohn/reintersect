<script module lang="ts">
  import { Button, Input, Table } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect } from "storybook/test";
  import SettingsPageShell from "./SettingsPageShell.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Page shell",
    component: SettingsPageShell,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const middleOf = (element: Element | undefined) => {
    const box = element?.getBoundingClientRect();

    return box === undefined ? Number.NaN : box.top + box.height / 2;
  };

  const centresTheAction = async ({ canvasElement }: PlayContext) => {
    const [text, action] = Array.from(canvasElement.querySelector("header")?.children ?? []);

    await expect(Math.abs(middleOf(text) - middleOf(action))).toBeLessThanOrEqual(1);
  };
</script>

{#snippet profile(id: string)}
  <label for={id} class="flex flex-col gap-2 text-sm">
    Workspace name
    <Input {id} value="Design studio" />
  </label>
{/snippet}

{#snippet actions()}
  <Button>Invite members</Button>
{/snippet}

<Story name="Centered form" asChild>
  <SettingsPageShell title="Workspace" description="Manage your workspace details.">
    {@render profile("workspace-name")}
  </SettingsPageShell>
</Story>

<Story name="Wide table" asChild play={centresTheAction}>
  <SettingsPageShell
    wide
    title="Members"
    description="Manage who has access to your workspace."
    {actions}
  >
    <Table.Root>
      <Table.Header
        ><Table.Row
          ><Table.Head>Member</Table.Head><Table.Head>Role</Table.Head></Table.Row
        ></Table.Header
      >
      <Table.Body
        ><Table.Row
          ><Table.Cell>Alexandria Montgomery</Table.Cell><Table.Cell>Admin</Table.Cell></Table.Row
        ></Table.Body
      >
    </Table.Root>
  </SettingsPageShell>
</Story>

<Story name="Mobile long title and actions" asChild>
  <div class="max-w-[390px]">
    <SettingsPageShell
      title="Workspace membership and access settings"
      description="Review the people who can access this workspace and invite your teammates."
      {actions}
    >
      {@render profile("mobile-workspace-name")}
    </SettingsPageShell>
  </div>
</Story>

<Story name="Loading" asChild>
  <SettingsPageShell title="Members">
    <p role="status" class="py-8 text-sm text-muted-foreground">Loading members…</p>
  </SettingsPageShell>
</Story>

<Story name="Error" asChild>
  <SettingsPageShell title="Members">
    <p role="alert" class="py-8 text-sm text-muted-foreground">
      Check your connection, then try again.
    </p>
  </SettingsPageShell>
</Story>

<Story name="Empty" asChild>
  <SettingsPageShell title="Invites" {actions}>
    <p class="py-8 text-sm text-muted-foreground">No pending invites.</p>
  </SettingsPageShell>
</Story>
