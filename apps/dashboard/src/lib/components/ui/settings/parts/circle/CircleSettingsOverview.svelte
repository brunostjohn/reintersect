<script lang="ts">
  import Bell from "@lucide/svelte/icons/bell";
  import Blocks from "@lucide/svelte/icons/blocks";
  import Brain from "@lucide/svelte/icons/brain";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Lock from "@lucide/svelte/icons/lock";
  import Settings from "@lucide/svelte/icons/settings";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import Users from "@lucide/svelte/icons/users";
  import { useOptionalCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroQuery } from "$lib/components/zero";
  import { useAgentMemoryFeature, useCirclePermissions, useMemoryExtrasFeature } from "$lib/hooks";
  import CircleSettingsDangerZone from "./CircleSettingsDangerZone.svelte";

  interface Props {
    slug: string;
  }

  interface OverviewRow {
    path: string;
    icon: typeof Bell;
    title: string;
    description: string;
    count?: number;
  }

  const { slug }: Props = $props();

  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug }));
  const circlePermissions = useCirclePermissions(() => ({ slug }));
  const memoryFeature = useAgentMemoryFeature();
  const extrasFeature = useMemoryExtrasFeature();
  const customEmoji = useOptionalCustomEmojiAdapter();

  const isOwner = $derived(circlePermissions.hasRole("owner"));
  const canManage = $derived(circlePermissions.hasRole(["owner", "admin"]));
  const memberCount = $derived((circleQuery.current?.teamMembers.length ?? 0) + 1);
  const teamId = $derived(circleQuery.current?.id);
  const appStreamsQuery = useZeroQuery(() =>
    teamId === undefined ? undefined : queries.appStreams.forCircle({ teamId }),
  );
  const activeAppStreamCount = $derived(
    appStreamsQuery.loading || appStreamsQuery.error
      ? undefined
      : appStreamsQuery.current?.filter((stream) => stream.revokedAt === null).length,
  );
  const emojiCount = $derived(
    Array.filter(
      customEmoji?.all ?? [],
      (record) => record.deletedAt === null && record.teamId === circleQuery.current?.id,
    ).length,
  );
  const accessDescription = $derived(
    circleQuery.current?.visibility === "public"
      ? "Accessible to all workspace members"
      : "Accessible only to Invited members",
  );
  const rows = $derived<OverviewRow[]>([
    ...(canManage
      ? [
          {
            path: "general",
            icon: Settings,
            title: "General",
            description: "Banner and appearance",
          },
          {
            path: "access",
            icon: Lock,
            title: "Access",
            description: "Visibility and permissions",
          },
          {
            path: "members",
            icon: Users,
            title: "Members",
            description: "Manage circle members",
            count: memberCount,
          },
        ]
      : []),
    {
      path: "emoji",
      icon: SmilePlus,
      title: "Emoji",
      description: "Custom emoji for this circle",
      count: emojiCount > 0 ? emojiCount : undefined,
    },
    {
      path: "notifications",
      icon: Bell,
      title: "Notifications",
      description: "How this circle reaches you",
    },
    {
      path: "apps",
      icon: Blocks,
      title: "Apps",
      description: "App streams that post here",
      count: activeAppStreamCount,
    },
    ...(memoryFeature.current
      ? [
          {
            path: "memory",
            icon: Brain,
            title: "Memory",
            description: "What agents remember",
          },
        ]
      : []),
    ...(canManage && extrasFeature.current
      ? [
          {
            path: "integrations",
            icon: Blocks,
            title: "Integrations",
            description:
              "Link GitHub repositories, Linear teams and Granola folders to this circle",
          },
        ]
      : []),
  ]);
</script>

{#if circleQuery.current}
  {@const circle = circleQuery.current}
  <section class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-6 sm:px-10 lg:pt-11">
    <header class="mb-8">
      <div class="flex items-start justify-between gap-4">
        <div class="min-w-0 space-y-1">
          <div class="flex min-w-0 items-center gap-2.5">
            <span class="text-[22px] leading-none" aria-hidden="true">{circle.emoji}</span>
            <h1 class="truncate text-xl font-semibold tracking-[-0.02em]">{circle.name}</h1>
            {#if circle.visibility === "private"}
              <Lock class="size-3.5 shrink-0 text-muted-foreground" aria-label="Private circle" />
            {/if}
          </div>
          <p class="text-[13px] text-muted-foreground sm:text-[13.5px]">{accessDescription}</p>
        </div>
        <a
          href={`/circles/${slug}`}
          class="inline-flex h-8 shrink-0 items-center gap-1 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          View circle
          <ChevronRight class="size-3.5" />
        </a>
      </div>
    </header>

    <nav
      aria-label={`${circle.name} settings`}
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
    />
  </section>
{/if}
