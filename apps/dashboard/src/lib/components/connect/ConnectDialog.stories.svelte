<script module lang="ts">
  import type { ConnectSettingsOwnPeer } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ConnectDialog from "./ConnectDialog.svelte";
  import ConnectionsPlayground from "./ConnectionsPlayground.svelte";
  import {
    STORY_HOST_DISCORD,
    STORY_HOST_DISCORD_LAPSED,
    STORY_HOST_DISCORD_PAUSED,
    STORY_HOST_DISCORD_REVOKED,
    STORY_HOST_POPULATED,
    STORY_TEAM_ID,
  } from "./connectSettingsStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle connections/Connect dialog",
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };

  const paths = async (canvasElement: HTMLElement) =>
    within(
      await within(canvasElement.ownerDocument.body).findByRole("dialog", {
        name: m.connect_settings_dialog_title(),
      }),
    );

  interface ExpectedPaths {
    readonly slack: boolean;
    readonly discord: boolean;
  }

  const expectPaths = async (canvasElement: HTMLElement, { slack, discord }: ExpectedPaths) => {
    const dialog = await paths(canvasElement);
    const expected = [
      m.connect_settings_dialog_reintersect_title(),
      ...(slack ? [m.connect_settings_dialog_slack_title()] : []),
      ...(discord ? [m.connect_settings_dialog_discord_title()] : []),
    ];
    const rows = dialog.getAllByRole("listitem");

    await expect(rows).toHaveLength(expected.length);
    for (const [index, title] of expected.entries()) {
      await expect(rows[index]).toHaveTextContent(title);
    }
  };
</script>

{#snippet anotherInvite(connection: ConnectSettingsOwnPeer)}
  <ConnectionsPlayground {connection}>
    <ConnectDialog
      open
      teamId={STORY_TEAM_ID}
      connectionId="connection-story"
      onOpenChange={() => {}}
    />
  </ConnectionsPlayground>
{/snippet}

<Story
  name="New connection"
  play={async ({ canvasElement }) => {
    await expectPaths(canvasElement, { slack: true, discord: true });
    await expect(
      (await paths(canvasElement)).getByText(m.connect_settings_history_hint_chat()),
    ).toBeVisible();
  }}
>
  <ConnectionsPlayground>
    <ConnectDialog open teamId={STORY_TEAM_ID} onOpenChange={() => {}} />
  </ConnectionsPlayground>
</Story>

<Story name="Another invite">
  <ConnectionsPlayground>
    <ConnectDialog
      open
      teamId={STORY_TEAM_ID}
      connectionId="connection-story"
      onOpenChange={() => {}}
    />
  </ConnectionsPlayground>
</Story>

<Story
  name="Another invite with a Slack channel hides Discord"
  play={async ({ canvasElement }) => expectPaths(canvasElement, { slack: true, discord: false })}
>
  {@render anotherInvite(STORY_HOST_POPULATED)}
</Story>

<Story
  name="Another invite with a Discord channel hides Slack"
  play={async ({ canvasElement }) => expectPaths(canvasElement, { slack: false, discord: true })}
>
  {@render anotherInvite(STORY_HOST_DISCORD)}
</Story>

<Story
  name="Paused Discord channel still hides Slack"
  play={async ({ canvasElement }) => expectPaths(canvasElement, { slack: false, discord: true })}
>
  {@render anotherInvite(STORY_HOST_DISCORD_PAUSED)}
</Story>

<Story
  name="Lapsed subscription keeps the Discord path only"
  play={async ({ canvasElement }) => expectPaths(canvasElement, { slack: false, discord: true })}
>
  {@render anotherInvite(STORY_HOST_DISCORD_LAPSED)}
</Story>

<Story
  name="Revoked Discord channel offers both again"
  play={async ({ canvasElement }) => expectPaths(canvasElement, { slack: true, discord: true })}
>
  {@render anotherInvite(STORY_HOST_DISCORD_REVOKED)}
</Story>

<Story name="Create fails">
  <ConnectionsPlayground failing>
    <ConnectDialog open teamId={STORY_TEAM_ID} onOpenChange={() => {}} />
  </ConnectionsPlayground>
</Story>

<Story name="Phone drawer" globals={phoneViewport}>
  <ConnectionsPlayground>
    <ConnectDialog open teamId={STORY_TEAM_ID} onOpenChange={() => {}} />
  </ConnectionsPlayground>
</Story>
