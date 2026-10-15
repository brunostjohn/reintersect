<script lang="ts">
  import type { CircleSettingsSection } from "./circleSettingsSections";
  import Bell from "@lucide/svelte/icons/bell";
  import Blocks from "@lucide/svelte/icons/blocks";
  import Brain from "@lucide/svelte/icons/brain";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Link2 from "@lucide/svelte/icons/link-2";
  import Lock from "@lucide/svelte/icons/lock";
  import Settings from "@lucide/svelte/icons/settings";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import Tags from "@lucide/svelte/icons/tags";
  import Users from "@lucide/svelte/icons/users";
  import Webhook from "@lucide/svelte/icons/webhook";
  import ConnectPeerLogo from "@reintersect/connect-svelte/components/ConnectPeerLogo";
  import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
  import { m } from "@reintersect/copy/messages";
  import { useOptionalCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { CIRCLE_MEMBERS_PAGE_SIZE, getCircleMembersPageQuery, queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { useCircleChatSettings } from "$lib/components/circleChat/settings";
  import { connectKindLabel } from "$lib/components/connect/peerLabels";
  import { useConnectFlag } from "$lib/components/connect/useConnectFlag.svelte";
  import { isJoinedMember } from "$lib/components/teams/joinedMember";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroQuery } from "$lib/components/zero";
  import { useAgentMemoryFeature, useCirclePermissions, useMemoryExtrasFeature } from "$lib/hooks";
  import { useSettingsRoutePrefetch } from "$lib/prefetches/settings/useSettingsRoutePrefetch.svelte";
  import { createRouteIntent } from "$lib/prefetches/slotIntent.svelte";
  import CircleSettingsDangerZone from "./CircleSettingsDangerZone.svelte";
  import { circleSettingsSections } from "./circleSettingsSections";

  interface Props {
    slug: string;
  }

  interface OverviewRow {
    icon: typeof Bell;
    title: string;
    description: string;
    count?: number | string;
  }

  const { slug }: Props = $props();

  const circleQuery = useZeroQuery(() => queries.circles.findBySlug({ teamSlug: slug }));
  const membersQuery = useZeroQuery(() =>
    getCircleMembersPageQuery({
      circleSlug: slug,
      excludeSelf: true,
      dir: "backward",
      limit: CIRCLE_MEMBERS_PAGE_SIZE,
      start: null,
    }),
  );
  const circlePermissions = useCirclePermissions(() => ({ slug }));
  const memoryFeature = useAgentMemoryFeature();
  const extrasFeature = useMemoryExtrasFeature();
  const customEmoji = useOptionalCustomEmojiAdapter();
  const connectFlag = useConnectFlag();
  const circleChat = useCircleChatSettings(() => slug);

  const circle = $derived(
    !circleQuery.stale && circleQuery.current?.slug === slug ? circleQuery.current : undefined,
  );
  const member = $derived(
    circle !== undefined &&
      !circlePermissions.query.stale &&
      circlePermissions.query.complete &&
      circlePermissions.query.current?.teamId === circle.id
      ? circlePermissions.query.current
      : undefined,
  );
  const isOwner = $derived(circlePermissions.hasRole("owner") && member !== undefined);
  const canManage = $derived(circlePermissions.hasRole(["owner", "admin"]) && member !== undefined);
  const memberCount = $derived.by(() => {
    if (membersQuery.stale || !membersQuery.complete || member === undefined) return undefined;
    if (membersQuery.current.length >= CIRCLE_MEMBERS_PAGE_SIZE) {
      return `${CIRCLE_MEMBERS_PAGE_SIZE}+`;
    }

    return membersQuery.current.length + Number(isJoinedMember(member));
  });
  const teamId = $derived(circle?.id);
  const external = $derived(circle?.external === true);
  const appStreamsQuery = useZeroQuery(() =>
    teamId === undefined ? undefined : queries.appStreams.forCircle({ teamId }),
  );
  const activeAppStreamCount = $derived(
    appStreamsQuery.stale || appStreamsQuery.loading || appStreamsQuery.error
      ? undefined
      : appStreamsQuery.current?.filter((stream) => stream.revokedAt === null).length,
  );
  const statusesQuery = useZeroQuery(() =>
    teamId === undefined || circleChat.state !== "chat" || !canManage
      ? undefined
      : queries.circleChat.statuses({ teamId }),
  );
  const proposalCount = $derived(
    Array.filter(statusesQuery.current ?? [], ({ state }) => state === "proposed").length,
  );
  const statusesDescription = $derived(
    proposalCount > 0
      ? m.circle_chat_settings_statuses_overview_proposals({ count: proposalCount })
      : m.circle_chat_settings_statuses_overview_description(),
  );
  const connectionQuery = useZeroQuery(() =>
    teamId === undefined || !external ? undefined : queries.connect.forCircle({ teamId }),
  );
  const connection = $derived(
    connectionQuery.current ? connectIdentity(connectionQuery.current) : undefined,
  );
  const counterpart = $derived(connection?.counterpart);
  const connectionsDescription = $derived.by(() => {
    if (counterpart) {
      return m.connect_settings_overview_shared_with({
        workspace: counterpart.displayName,
        kind: connectKindLabel(counterpart.kind),
      });
    }
    if (connection) return m.connect_settings_overview_waiting();

    return m.connect_settings_overview_not_connected();
  });
  const emojiCount = $derived(
    Array.filter(
      customEmoji?.all ?? [],
      (record) => record.deletedAt === null && record.teamId === circle?.id,
    ).length,
  );
  const accessDescription = $derived(
    circle?.visibility === "public"
      ? m.settings_circle_overview_public_access()
      : m.settings_circle_overview_private_access(),
  );
  const sections = $derived(
    circleSettingsSections({
      canManage,
      connections: external && (connection !== undefined || connectFlag.flagValue === true),
      chat: circleChat.state === "chat",
      memory: memoryFeature.current,
      integrations: extrasFeature.current,
    }),
  );
  const overviewRows = $derived<Record<CircleSettingsSection, OverviewRow>>({
    general: {
      icon: Settings,
      title: m.common_labels_general(),
      description: m.settings_circle_overview_general_description(),
    },
    access: {
      icon: Lock,
      title: m.common_labels_access(),
      description: m.settings_circle_overview_access_description(),
    },
    members: {
      icon: Users,
      title: m.common_labels_members(),
      description: m.settings_circle_overview_members_description(),
      count: memberCount,
    },
    connections: {
      icon: Link2,
      title: m.connect_settings_overview_title(),
      description: connectionsDescription,
    },
    emoji: {
      icon: SmilePlus,
      title: m.common_labels_emoji(),
      description: m.settings_circle_overview_emoji_description(),
      count: emojiCount > 0 ? emojiCount : undefined,
    },
    notifications: {
      icon: Bell,
      title: m.common_labels_notifications(),
      description: m.settings_circle_overview_notifications_description(),
    },
    statuses: {
      icon: Tags,
      title: m.circle_chat_settings_statuses_title(),
      description: statusesDescription,
    },
    webhooks: {
      icon: Webhook,
      title: m.settings_circle_webhooks_title(),
      description: m.settings_circle_apps_overview_description(),
      count: activeAppStreamCount,
    },
    memory: {
      icon: Brain,
      title: m.common_labels_memory(),
      description: m.settings_circle_overview_memory_description(),
    },
    integrations: {
      icon: Blocks,
      title: m.common_labels_integrations(),
      description: m.settings_circle_overview_integrations_description(),
    },
  });
  const rows = $derived(Array.map(sections, (path) => ({ path, ...overviewRows[path] })));
  const rowIntent = createRouteIntent();

  useSettingsRoutePrefetch(() => ({ href: rowIntent.target }));
</script>

{#if circle}
  <section class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-6 sm:px-10 lg:pt-11">
    <header class="mb-8 flex items-center justify-between gap-4">
      <div class="flex min-w-0 items-center gap-3">
        <span class="flex size-10 shrink-0 items-center justify-center" aria-hidden="true">
          {#if counterpart}
            <ConnectPeerLogo
              id={counterpart.id}
              organizationId={counterpart.organizationId}
              name={counterpart.displayName}
              avatarUrl={counterpart.avatarUrl}
              class="size-10"
              fallbackClass="text-sm"
            />
          {:else}
            <span class="text-[26px] leading-none">{circle.emoji}</span>
          {/if}
        </span>
        <div class="min-w-0">
          <div class="flex min-w-0 items-baseline gap-2">
            <h1 class="truncate text-xl font-semibold tracking-[-0.02em]">
              {counterpart?.displayName ?? circle.name}
            </h1>
            {#if counterpart && counterpart.displayName !== circle.name}
              <span class="min-w-0 shrink-[999] truncate text-[13px] text-muted-foreground">
                {circle.name}
              </span>
            {/if}
            {#if circle.visibility === "private"}
              <Lock
                class="size-3.5 shrink-0 self-center text-muted-foreground"
                aria-label={m.common_labels_private_circle()}
              />
            {/if}
          </div>
          <p class="text-[13px] text-muted-foreground sm:text-[13.5px]">{accessDescription}</p>
        </div>
      </div>
      <a
        href={`/circles/${slug}`}
        class="inline-flex h-8 shrink-0 items-center gap-1 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {m.settings_circle_overview_view_circle()}
        <ChevronRight class="size-3.5" />
      </a>
    </header>

    <nav
      aria-label={m.settings_circle_overview_nav_label({ name: circle.name })}
      class="overflow-hidden rounded-xl border border-muted-foreground/20"
    >
      {#each rows as row, index (row.path)}
        {@const href = `/settings/circle/${slug}/${row.path}`}
        {#if index > 0}
          <div class="border-t border-border/70"></div>
        {/if}
        <a
          {href}
          onclick={(event) => navigateWithinSettings(event, href)}
          {@attach rowIntent.attach(href)}
          class="group flex items-center gap-3.5 px-4 py-4 transition-colors active:bg-muted focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [@media(hover:hover)]:hover:bg-accent/40 sm:px-5"
        >
          <row.icon
            class="size-4 shrink-0 text-muted-foreground transition-colors group-focus-visible:text-foreground [@media(hover:hover)]:group-hover:text-foreground"
            strokeWidth={1.75}
          />
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-medium">{row.title}</span>
            <span class="mt-px block truncate text-[13px] text-muted-foreground">
              {row.description}
            </span>
          </span>
          {#if row.count !== undefined}
            <span class="ml-auto text-[13px] tabular-nums text-muted-foreground">{row.count}</span>
          {/if}
          <ChevronRight
            class="size-3.5 shrink-0 text-muted-foreground/70 transition-colors group-focus-visible:text-foreground [@media(hover:hover)]:group-hover:text-foreground"
          />
        </a>
      {/each}
    </nav>

    <CircleSettingsDangerZone
      teamId={circle.id}
      {isOwner}
      canDelete={canManage}
      name={circle.name}
      {slug}
      visibility={circle.visibility}
      joinPolicy={circle.joinPolicy}
    />
  </section>
{/if}
