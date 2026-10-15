<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import CircleSettingsMembers from "$lib/components/ui/settings/parts/circle/CircleSettingsMembers.svelte";
  import {
    STORY_CIRCLE_MEMBERS,
    STORY_ME,
    storyCircleMember,
  } from "$lib/components/ui/settings/parts/members/membersStoryZero";
  import CircleMembersPlayground from "./CircleMembersPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle members",
    parameters: { layout: "fullscreen" },
  });

  const phone = { viewport: { value: "mobile1", isRotated: false } };
  const light = { darkMode: { current: "light" } };

  const AS_MEMBER = STORY_CIRCLE_MEMBERS.map((row) =>
    row.memberId === STORY_ME.id ? storyCircleMember(STORY_ME, "member", 280) : row,
  );

  const offersInvite = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await expect(
      await canvas.findByRole("button", { name: m.circles_actions_add_members() }),
    ).toBeVisible();
  };
</script>

<Story name="Private" play={offersInvite}>
  <CircleMembersPlayground rows={STORY_CIRCLE_MEMBERS} visibility="private">
    <CircleSettingsMembers slug="design" />
  </CircleMembersPlayground>
</Story>

<Story name="Private, light" parameters={light}>
  <CircleMembersPlayground rows={STORY_CIRCLE_MEMBERS} visibility="private">
    <CircleSettingsMembers slug="design" />
  </CircleMembersPlayground>
</Story>

<Story name="Public">
  <CircleMembersPlayground rows={STORY_CIRCLE_MEMBERS} visibility="public">
    <CircleSettingsMembers slug="design" />
  </CircleMembersPlayground>
</Story>

<Story
  name="Viewer is a member"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByRole("list", { name: m.common_labels_members() })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: m.circles_actions_add_members() })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: /Role for/ })).not.toBeInTheDocument();
  }}
>
  <CircleMembersPlayground rows={AS_MEMBER} visibility="private" myRole="member">
    <CircleSettingsMembers slug="design" />
  </CircleMembersPlayground>
</Story>

<Story name="Admins">
  <CircleMembersPlayground rows={STORY_CIRCLE_MEMBERS} params={{ filter: "admins" }}>
    <CircleSettingsMembers slug="design" />
  </CircleMembersPlayground>
</Story>

<Story name="Search with no matches">
  <CircleMembersPlayground rows={STORY_CIRCLE_MEMBERS} params={{ q: "zelda" }}>
    <CircleSettingsMembers slug="design" />
  </CircleMembersPlayground>
</Story>

<Story name="Loading">
  <CircleMembersPlayground rows="loading">
    <CircleSettingsMembers slug="design" />
  </CircleMembersPlayground>
</Story>

<Story name="Error">
  <CircleMembersPlayground rows="error">
    <CircleSettingsMembers slug="design" />
  </CircleMembersPlayground>
</Story>

<Story name="Phone" globals={phone}>
  <CircleMembersPlayground rows={STORY_CIRCLE_MEMBERS} visibility="private">
    <CircleSettingsMembers slug="design" />
  </CircleMembersPlayground>
</Story>

<Story
  name="Narrow member"
  globals={phone}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    for (const name of ["Priya Shah", "Marcus Chen"]) {
      const label = await canvas.findByText(name, { exact: true });

      await expect(label).toBeVisible();
      await expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
    }

    const member = AS_MEMBER.find((row) => row.memberId === "member-long");

    if (!member) throw new Error("Long-name member fixture is missing");

    await userEvent.click(canvas.getByRole("button", {
      name: m.circles_members_email_copy_label({ email: member.member.user.email }),
    }));
    await expect(await canvas.findByText(m.common_status_copied(), { exact: true })).toBeInTheDocument();
    await expect(within(canvasElement.ownerDocument.body).queryByRole("dialog")).not.toBeInTheDocument();
  }}
>
  <div class="w-[320px] max-w-full">
    <CircleMembersPlayground rows={AS_MEMBER} visibility="private" myRole="member">
      <CircleSettingsMembers slug="design" />
    </CircleMembersPlayground>
  </div>
</Story>
