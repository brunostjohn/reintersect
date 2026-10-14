<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import SettingsListPlayground from "$lib/components/ui/settings/parts/list/SettingsListPlayground.svelte";
  import RoleSelect from "$lib/components/ui/settings/parts/organisation/membersTable/roleSelect.svelte";
  import MemberListRow from "./MemberListRow.svelte";
  import MemberListSkeleton from "./MemberListSkeleton.svelte";
  import { memberStatusOf } from "./memberStatus";
  import { STORY_ME, STORY_MEMBERS, STORY_OWNER } from "./membersStoryZero";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Member row",
    parameters: { layout: "fullscreen" },
  });

  const phone = { viewport: { value: "mobile1", isRotated: false } };
  const light = { darkMode: { current: "light" } };

  const [PRIYA, MARCUS, SOFIA, LONG] = STORY_MEMBERS;
  const ONLINE = [STORY_ME.id, MARCUS.id];

  const opensSelfMenu = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);

    await userEvent.click(
      await canvas.findByRole("button", { name: m.common_a11y_actions_for({ name: "Ana Kim" }) }),
    );
    await expect(
      await body.findByRole("menuitem", { name: m.settings_workspace_member_row_edit_profile() }),
    ).toBeVisible();
  };
</script>

{#snippet adminRole()}
  <RoleSelect
    value={MARCUS.role}
    id={MARCUS.id}
    label={m.settings_workspace_member_row_role_for({ name: MARCUS.user.name })}
    showError={false}
  />
{/snippet}

{#snippet memberRole()}
  <RoleSelect
    value={SOFIA.role}
    id={SOFIA.id}
    label={m.settings_workspace_member_row_role_for({ name: SOFIA.user.name })}
    showError={false}
  />
{/snippet}

{#snippet rows()}
  <div class="mx-auto w-full max-w-[704px] px-4 py-10 sm:px-10">
    <!-- biome-ignore lint/a11y/useSemanticElements: the rows render their own listitem wrappers -->
    <div
      class="@container overflow-clip rounded-xl border border-muted-foreground/20"
      role="list"
      aria-label={m.common_labels_members()}
    >
      <MemberListRow
        memberId={STORY_ME.id}
        user={STORY_ME.user}
        subtitle={STORY_ME.subtitle}
        isMe
        roleLabel={m.common_labels_admin()}
        divided={false}
        onopen={() => undefined}
      />
      <MemberListRow
        memberId={STORY_OWNER.id}
        user={STORY_OWNER.user}
        subtitle={STORY_OWNER.subtitle}
        isMe={false}
        roleLabel={m.common_labels_owner()}
        divided
        onopen={() => undefined}
      />
      <MemberListRow
        memberId={MARCUS.id}
        user={MARCUS.user}
        subtitle={MARCUS.subtitle}
        status={memberStatusOf(MARCUS)}
        isMe={false}
        roleLabel={m.common_labels_admin()}
        divided
        roleControl={adminRole}
        removal={{ label: m.settings_workspace_members_remove_from_workspace(), onremove: () => undefined }}
        onopen={() => undefined}
      />
      <MemberListRow
        memberId={PRIYA.id}
        user={PRIYA.user}
        subtitle={PRIYA.subtitle}
        status={memberStatusOf(PRIYA)}
        isMe={false}
        roleLabel={m.common_labels_member()}
        divided
        onopen={() => undefined}
      />
      <MemberListRow
        memberId={SOFIA.id}
        user={SOFIA.user}
        isMe={false}
        roleLabel={m.common_labels_member()}
        divided
        roleControl={memberRole}
        error={m.settings_workspace_members_role_update_failed()}
        removal={{ label: m.settings_workspace_members_remove_from_workspace(), onremove: () => undefined }}
        onopen={() => undefined}
      />
      <MemberListRow
        memberId={LONG.id}
        user={LONG.user}
        subtitle={LONG.subtitle}
        isMe={false}
        roleLabel={m.common_labels_member()}
        divided
        onopen={() => undefined}
      />
    </div>
  </div>
{/snippet}

<Story name="Rows" play={opensSelfMenu}>
  <SettingsListPlayground viewFor={() => undefined} onlineMemberIds={ONLINE}>
    {@render rows()}
  </SettingsListPlayground>
</Story>

<Story name="Rows, light" parameters={light}>
  <SettingsListPlayground viewFor={() => undefined} onlineMemberIds={ONLINE}>
    {@render rows()}
  </SettingsListPlayground>
</Story>

<Story name="Rows, phone" globals={phone}>
  <SettingsListPlayground viewFor={() => undefined} onlineMemberIds={ONLINE}>
    {@render rows()}
  </SettingsListPlayground>
</Story>

<Story name="Seen by a member">
  <SettingsListPlayground viewFor={() => undefined} onlineMemberIds={ONLINE}>
    <div class="mx-auto w-full max-w-[704px] px-4 py-10 sm:px-10">
      <!-- biome-ignore lint/a11y/useSemanticElements: the rows render their own listitem wrappers -->
      <div
        class="@container overflow-clip rounded-xl border border-muted-foreground/20"
        role="list"
        aria-label={m.common_labels_members()}
      >
        <MemberListRow
          memberId={STORY_OWNER.id}
          user={STORY_OWNER.user}
          subtitle={STORY_OWNER.subtitle}
          isMe={false}
          roleLabel={m.common_labels_owner()}
          divided={false}
          onopen={() => undefined}
        />
        <MemberListRow
          memberId={MARCUS.id}
          user={MARCUS.user}
          subtitle={MARCUS.subtitle}
          isMe={false}
          roleLabel={m.common_labels_admin()}
          divided
          onopen={() => undefined}
        />
        <MemberListRow
          memberId={SOFIA.id}
          user={SOFIA.user}
          isMe={false}
          roleLabel={m.common_labels_member()}
          divided
          onopen={() => undefined}
        />
      </div>
    </div>
  </SettingsListPlayground>
</Story>

<Story name="Narrow row">
  <SettingsListPlayground viewFor={() => undefined} onlineMemberIds={ONLINE}>
    <div class="px-4 py-10">
      <!-- biome-ignore lint/a11y/useSemanticElements: the rows render their own listitem wrappers -->
      <div
        class="@container w-[20rem] overflow-clip rounded-xl border border-muted-foreground/20"
        role="list"
        aria-label={m.common_labels_members()}
      >
        <MemberListRow
          memberId={STORY_ME.id}
          user={STORY_ME.user}
          subtitle={STORY_ME.subtitle}
          isMe
          roleLabel={m.common_labels_admin()}
          divided={false}
          onopen={() => undefined}
        />
        <MemberListRow
          memberId={MARCUS.id}
          user={MARCUS.user}
          subtitle={MARCUS.subtitle}
          status={memberStatusOf(MARCUS)}
          isMe={false}
          roleLabel={m.common_labels_admin()}
          divided
          roleControl={adminRole}
          onopen={() => undefined}
        />
        <MemberListRow
          memberId={LONG.id}
          user={LONG.user}
          subtitle={LONG.subtitle}
          isMe={false}
          roleLabel={m.common_labels_member()}
          divided
          onopen={() => undefined}
        />
      </div>
    </div>
  </SettingsListPlayground>
</Story>

<Story name="Loading">
  <SettingsListPlayground viewFor={() => undefined}>
    <div class="mx-auto w-full max-w-[704px] px-4 py-10 sm:px-10">
      <MemberListSkeleton label={m.settings_workspace_members_loading()} framed />
    </div>
  </SettingsListPlayground>
</Story>
