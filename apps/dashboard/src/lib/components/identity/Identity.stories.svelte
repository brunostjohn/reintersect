<script module lang="ts">
  import AppChip from "@reintersect/connect-svelte/components/AppChip";
  import ExternalAuthorSubtitle from "@reintersect/connect-svelte/components/ExternalAuthorSubtitle";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { actorIdentity } from "$lib/identity/actorIdentity";
  import { type AgentNoun, DEFAULT_AGENT_NOUN, useAgentNoun } from "$lib/preferences";
  import ActorAvatar from "./ActorAvatar.svelte";
  import ActorChip from "./ActorChip.svelte";
  import AgentChip from "./AgentChip.svelte";
  import AppStreamAvatar from "./AppStreamAvatar.svelte";
  import IdentityName from "./IdentityName.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Identity/Actor avatar",
  });

  const OPTIONS = { fallbackId: "member-unknown", teamSlug: "design" };
  const SIZES = ["size-4", "size-6", "size-8", "size-10"];
  const STREAM = { id: "stream-github", name: "GitHub", revokedAt: null };
  const PERSONA_IMAGE =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Ccircle cx='20' cy='20' r='20' fill='%230ea5e9'/%3E%3C/svg%3E";
  const BROKEN_IMAGE = "data:image/png;base64,broken";

  const MEMBER_WITH_IMAGE = actorIdentity(
    {
      id: "member-ada",
      kind: "member",
      member: {
        id: "member-ada",
        subtitle: "Design lead",
        user: {
          name: "Ada Lovelace",
          firstName: "Ada",
          lastName: "Lovelace",
          image: "avatars/member-ada.png",
        },
      },
    },
    OPTIONS,
  );

  const MEMBER_FACEHASH = actorIdentity(
    {
      id: "member-grace",
      kind: "member",
      member: {
        id: "member-grace",
        user: { name: "Grace Hopper", firstName: "Grace", lastName: "Hopper", image: null },
      },
    },
    OPTIONS,
  );

  const UNLOADED_ACTOR = actorIdentity(null, OPTIONS);

  const APP_TOOLKIT = actorIdentity(
    {
      id: "app-github",
      kind: "app",
      appStream: { ...STREAM, avatarToolkitSlug: "github" },
    },
    OPTIONS,
  );

  const APP_IMAGE = actorIdentity(
    {
      id: "app-deploys",
      kind: "app",
      displayName: "Deploy bot",
      avatarUrl: PERSONA_IMAGE,
      appStream: STREAM,
    },
    OPTIONS,
  );

  const APP_PERSONA = actorIdentity(
    { id: "app-dependabot", kind: "app", displayName: "dependabot", appStream: STREAM },
    OPTIONS,
  );

  const AVATAR_STATES = [
    { label: "Glyph", avatar: { kind: "glyph" as const } },
    { label: "Toolkit", avatar: { kind: "toolkit" as const, slug: "github" } },
    { label: "Image", avatar: { kind: "image" as const, url: PERSONA_IMAGE } },
  ];

  const APP_GLYPH = actorIdentity(
    { id: "app-alerts", kind: "app", appStream: { id: "stream-alerts", name: "Alerts" } },
    OPTIONS,
  );

  const APP_BROKEN = actorIdentity(
    {
      id: "app-broken",
      kind: "app",
      appStream: { ...STREAM, avatarUrl: BROKEN_IMAGE },
    },
    OPTIONS,
  );

  const APP_REVOKED = actorIdentity(
    {
      id: "app-revoked",
      kind: "app",
      appStream: { ...STREAM, avatarToolkitSlug: "github", revokedAt: 1_758_000_000_000 },
    },
    OPTIONS,
  );

  const INSTALLED_APP = actorIdentity(
    {
      id: "app-install-acme",
      kind: "app",
      appInstall: { app: { id: "app-acme", name: "Acme Deploys", iconAssetId: null } },
    },
    OPTIONS,
  );

  const INSTALLED_APP_ICON = {
    ...INSTALLED_APP,
    id: "app-install-acme-icon",
    avatar: { kind: "image" as const, url: PERSONA_IMAGE },
  };

  const AGENT = actorIdentity({ id: "reintersect", kind: "agent" }, OPTIONS);

  const withAgentNoun = (noun: AgentNoun) => () => {
    const store = useAgentNoun();
    store.bindUser("storybook-identity");
    store.set(noun);

    return () => store.set(DEFAULT_AGENT_NOUN);
  };

  const EXTERNAL_SLACK = actorIdentity(
    {
      id: "actor-aaron",
      kind: "external",
      displayName: "Aaron Boodman",
      avatarUrl: PERSONA_IMAGE,
      externalWorkspaceName: "Rocicorp",
      sourcePeer: { kind: "slack", displayName: "Rocicorp", avatarUrl: null },
    },
    OPTIONS,
  );

  const EXTERNAL_REINTERSECT = actorIdentity(
    {
      id: "actor-wile",
      kind: "external",
      displayName: "Wile Coyote",
      sourcePeer: { kind: "reintersect", displayName: "Acme", avatarUrl: null },
    },
    OPTIONS,
  );

  const EXTERNAL_BROKEN = actorIdentity(
    {
      id: "actor-erik",
      kind: "external",
      displayName: "Erik Arvidsson",
      avatarUrl: BROKEN_IMAGE,
      sourcePeer: { kind: "slack", displayName: "Rocicorp", avatarUrl: null },
    },
    OPTIONS,
  );

  const EXTERNAL_UNSYNCED = actorIdentity(
    { id: "actor-unsynced", kind: "external", displayName: "Aaron", sourcePeer: null },
    OPTIONS,
  );

  const EXTERNALS = [EXTERNAL_SLACK, EXTERNAL_REINTERSECT, EXTERNAL_BROKEN, EXTERNAL_UNSYNCED];

  const ROWS = [
    { label: "Member with image", identity: MEMBER_WITH_IMAGE },
    { label: "Member without image", identity: MEMBER_FACEHASH },
    { label: "Unloaded identity", identity: UNLOADED_ACTOR },
    { label: "App with toolkit logo", identity: APP_TOOLKIT },
    { label: "App with image", identity: APP_IMAGE },
    { label: "App persona on a stream", identity: APP_PERSONA },
    { label: "App without avatar", identity: APP_GLYPH },
    { label: "App with broken image", identity: APP_BROKEN },
    { label: "Revoked app", identity: APP_REVOKED },
    { label: "Installed app with icon", identity: INSTALLED_APP_ICON },
    { label: "Installed app without icon", identity: INSTALLED_APP },
    { label: "Reintersect", identity: AGENT },
    { label: "External person from Slack", identity: EXTERNAL_SLACK },
    { label: "External person from Acme", identity: EXTERNAL_REINTERSECT },
  ];
</script>

<Story name="Populated">
  <div class="flex flex-col gap-3 p-6">
    {#each ROWS as row (row.label)}
      <div class="flex items-center gap-2 text-sm">
        <ActorAvatar identity={row.identity} class="size-8" />
        <span class="font-medium"><IdentityName name={row.identity.name} /></span>
        <ActorChip identity={row.identity} />
        {#if row.identity.subtitle}
          <span class="text-muted-foreground">{row.identity.subtitle}</span>
        {/if}
        <span class="text-muted-foreground ml-auto text-xs">{row.label}</span>
      </div>
    {/each}
  </div>
</Story>

<Story name="Empty">
  <div class="flex items-center gap-2 p-6 text-sm">
    <ActorAvatar identity={UNLOADED_ACTOR} class="size-8" />
    <span class="font-medium"><IdentityName name={UNLOADED_ACTOR.name} /></span>
  </div>
</Story>

<Story name="Error">
  <div class="flex items-center gap-2 p-6 text-sm">
    <ActorAvatar identity={APP_BROKEN} class="size-8" />
    <span class="font-medium">{APP_BROKEN.name}</span>
    <AppChip />
  </div>
</Story>

<Story name="Loading">
  <div class="flex items-center gap-2 p-6 text-sm">
    <ActorAvatar identity={UNLOADED_ACTOR} class="size-8" />
    <span class="font-medium"><IdentityName name={UNLOADED_ACTOR.name} /></span>
  </div>
</Story>

<Story name="Sizes">
  <div class="flex flex-col gap-4 p-6">
    {#each [MEMBER_WITH_IMAGE, MEMBER_FACEHASH, APP_TOOLKIT, APP_IMAGE, APP_GLYPH, AGENT, EXTERNAL_SLACK, EXTERNAL_REINTERSECT] as identity (identity.id)}
      <div class="flex items-center gap-3">
        {#each SIZES as size (size)}
          <ActorAvatar {identity} class={size} />
        {/each}
      </div>
    {/each}
  </div>
</Story>

<Story name="App chip beside a name">
  <div class="flex items-center gap-1.5 p-6 text-sm">
    <ActorAvatar identity={APP_IMAGE} class="size-6" />
    <span class="font-medium">{APP_IMAGE.name}</span>
    <AppChip />
    {#if APP_IMAGE.subtitle}
      <span class="text-muted-foreground">· {APP_IMAGE.subtitle}</span>
    {/if}
  </div>
</Story>

<Story name="App avatar states">
  <div class="flex items-center gap-6 p-6">
    {#each AVATAR_STATES as entry (entry.label)}
      <div class="flex flex-col items-center gap-2 text-xs">
        <AppStreamAvatar avatar={entry.avatar} class="size-10" />
        <span class="text-muted-foreground">{entry.label}</span>
      </div>
    {/each}
  </div>
</Story>

<Story name="Promoted app author">
  <div class="flex flex-col gap-4 p-6">
    {#each [APP_GLYPH, APP_PERSONA] as identity (identity.id)}
      <div class="flex items-center gap-2.5">
        <ActorAvatar {identity} class="size-9" />
        <div class="flex min-w-0 flex-col">
          <div class="flex items-center gap-1.5 text-sm">
            <span class="font-medium">{identity.name}</span>
            <AppChip />
          </div>
          {#if identity.subtitle}
            <span class="text-muted-foreground text-xs">{identity.subtitle}</span>
          {/if}
        </div>
      </div>
    {/each}
  </div>
</Story>

<Story name="Reintersect author in a reply">
  <div class="flex flex-col gap-4 p-6">
    <div class="flex items-center gap-2 text-sm">
      <ActorAvatar identity={AGENT} sizes="24px" class="size-6" />
      <span class="font-medium leading-none">{AGENT.name}</span>
      <ActorChip identity={AGENT} />
    </div>
    <div class="flex items-center gap-2 text-sm">
      <ActorAvatar identity={APP_IMAGE} sizes="24px" class="size-6" />
      <span class="font-medium leading-none">{APP_IMAGE.name}</span>
      <ActorChip identity={APP_IMAGE} />
    </div>
  </div>
</Story>

<Story name="Agent chip (agent)" beforeEach={withAgentNoun("agent")}>
  <div class="flex items-center gap-2 p-6 text-sm">
    <ActorAvatar identity={AGENT} sizes="24px" class="size-6" />
    <span class="font-medium leading-none">{AGENT.name}</span>
    <AgentChip />
  </div>
</Story>

<Story name="Agent chip (clanker)" beforeEach={withAgentNoun("clanker")}>
  <div class="flex items-center gap-2 p-6 text-sm">
    <ActorAvatar identity={AGENT} sizes="24px" class="size-6" />
    <span class="font-medium leading-none">{AGENT.name}</span>
    <AgentChip />
  </div>
</Story>

<Story name="Agent chip (meeseeks)" beforeEach={withAgentNoun("meeseeks")}>
  <div class="flex items-center gap-2 p-6 text-sm">
    <ActorAvatar identity={AGENT} sizes="24px" class="size-6" />
    <span class="font-medium leading-none">{AGENT.name}</span>
    <AgentChip />
  </div>
</Story>

<Story name="External people">
  <div class="flex flex-col gap-4 p-6">
    {#each EXTERNALS as identity (identity.id)}
      <div class="flex items-center gap-2.5">
        <ActorAvatar {identity} sizes="36px" class="size-9" />
        <div class="flex min-w-0 flex-col gap-1">
          <span class="text-sm font-medium leading-none">{identity.name}</span>
          {#if identity.kind === "external" && identity.workspaceName !== null}
            <ExternalAuthorSubtitle
              workspaceName={identity.workspaceName}
              peerKind={identity.peerKind}
            />
          {/if}
        </div>
      </div>
    {/each}
  </div>
</Story>

<Story name="Installed app author in a reply">
  <div class="flex flex-col gap-3 p-6 text-sm">
    {#each [INSTALLED_APP_ICON, INSTALLED_APP] as identity (identity.id)}
      <div class="flex items-center gap-2">
        <ActorAvatar {identity} sizes="24px" class="size-6" />
        <span class="font-medium leading-none">{identity.name}</span>
        <ActorChip {identity} />
      </div>
    {/each}
  </div>
</Story>
