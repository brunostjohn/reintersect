<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import {
    STORY_ADMINS_ONLY,
    STORY_INVITES,
    STORY_MANY_MEMBERS,
    STORY_MEMBERS,
  } from "$lib/components/ui/settings/parts/members/membersStoryZero";
  import WorkspaceMembers from "./WorkspaceMembers.svelte";
  import WorkspaceMembersPlayground from "./WorkspaceMembersPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Members",
    parameters: { layout: "fullscreen" },
  });

  const phone = { viewport: { value: "mobile1", isRotated: false } };
  const light = { darkMode: { current: "light" } };

  const pinsSelfFirst = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const list = await canvas.findByRole("list", { name: m.common_labels_members() });
    const [first] = await within(list).findAllByRole("listitem");

    await expect(within(first).getByText(m.common_labels_you())).toBeVisible();
  };
</script>

<Story name="Populated" play={pinsSelfFirst}>
  <WorkspaceMembersPlayground members={STORY_MEMBERS} invites={STORY_INVITES}>
    <WorkspaceMembers />
  </WorkspaceMembersPlayground>
</Story>

<Story name="Populated, light" parameters={light}>
  <WorkspaceMembersPlayground members={STORY_MEMBERS} invites={STORY_INVITES}>
    <WorkspaceMembers />
  </WorkspaceMembersPlayground>
</Story>

<Story name="Many members">
  <WorkspaceMembersPlayground members={STORY_MANY_MEMBERS}>
    <WorkspaceMembers />
  </WorkspaceMembersPlayground>
</Story>

<Story name="No pending invites">
  <WorkspaceMembersPlayground members={STORY_MEMBERS} invites={[]}>
    <WorkspaceMembers />
  </WorkspaceMembersPlayground>
</Story>

<Story name="Loading">
  <WorkspaceMembersPlayground members="loading">
    <WorkspaceMembers />
  </WorkspaceMembersPlayground>
</Story>

<Story name="Error">
  <WorkspaceMembersPlayground members="error">
    <WorkspaceMembers />
  </WorkspaceMembersPlayground>
</Story>

<Story name="Search with no matches">
  <WorkspaceMembersPlayground members={STORY_MEMBERS} params={{ q: "zelda" }}>
    <WorkspaceMembers />
  </WorkspaceMembersPlayground>
</Story>

<Story name="Search">
  <WorkspaceMembersPlayground members={STORY_MEMBERS} params={{ q: "priya" }}>
    <WorkspaceMembers />
  </WorkspaceMembersPlayground>
</Story>

<Story name="Admins">
  <WorkspaceMembersPlayground members={STORY_MEMBERS} params={{ filter: "admins" }}>
    <WorkspaceMembers />
  </WorkspaceMembersPlayground>
</Story>

<Story name="Members filter empty">
  <WorkspaceMembersPlayground members={STORY_ADMINS_ONLY} params={{ filter: "members" }}>
    <WorkspaceMembers />
  </WorkspaceMembersPlayground>
</Story>

<Story name="Pending invites">
  <WorkspaceMembersPlayground
    members={STORY_MEMBERS}
    invites={STORY_INVITES}
    params={{ filter: "pending" }}
  >
    <WorkspaceMembers />
  </WorkspaceMembersPlayground>
</Story>

<Story name="Pending invites, empty">
  <WorkspaceMembersPlayground members={STORY_MEMBERS} invites={[]} params={{ filter: "pending" }}>
    <WorkspaceMembers />
  </WorkspaceMembersPlayground>
</Story>

<Story name="Pending invites, loading">
  <WorkspaceMembersPlayground
    members={STORY_MEMBERS}
    invites="loading"
    params={{ filter: "pending" }}
  >
    <WorkspaceMembers />
  </WorkspaceMembersPlayground>
</Story>

<Story name="Pending invites, error">
  <WorkspaceMembersPlayground
    members={STORY_MEMBERS}
    invites="error"
    params={{ filter: "pending" }}
  >
    <WorkspaceMembers />
  </WorkspaceMembersPlayground>
</Story>

<Story name="Phone" globals={phone}>
  <WorkspaceMembersPlayground members={STORY_MEMBERS} invites={STORY_INVITES}>
    <WorkspaceMembers />
  </WorkspaceMembersPlayground>
</Story>

<Story name="Phone, pending invites" globals={phone}>
  <WorkspaceMembersPlayground
    members={STORY_MEMBERS}
    invites={STORY_INVITES}
    params={{ filter: "pending" }}
  >
    <WorkspaceMembers />
  </WorkspaceMembersPlayground>
</Story>
