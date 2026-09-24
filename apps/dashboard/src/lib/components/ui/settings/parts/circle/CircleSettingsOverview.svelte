<script lang="ts">
  import Blocks from "@lucide/svelte/icons/blocks";
  import Brain from "@lucide/svelte/icons/brain";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Lock from "@lucide/svelte/icons/lock";
  import Settings from "@lucide/svelte/icons/settings";
  import Users from "@lucide/svelte/icons/users";
  import { queries } from "@reintersect/zero";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroQuery } from "$lib/components/zero";
  import { useAgentMemoryFeature, useCirclePermissions, useMemoryExtrasFeature } from "$lib/hooks";
  import CircleSettingsDangerZone from "./CircleSettingsDangerZone.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug }));
  const circlePermissions = useCirclePermissions(() => ({ slug }));
  const memoryFeature = useAgentMemoryFeature();
  const extrasFeature = useMemoryExtrasFeature();
  const memberCount = $derived((circleQuery.current?.teamMembers.length ?? 0) + 1);
  const accessDescription = $derived(
    circleQuery.current?.visibility === "public"
      ? "Accessible to all workspace members"
      : "Accessible only to Invited members",
  );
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
      <a
        href={`/settings/circle/${slug}/general`}
        onclick={(event) => navigateWithinSettings(event, `/settings/circle/${slug}/general`)}
        class="group flex items-center gap-3.5 px-4 py-4 transition-colors active:bg-muted focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [@media(hover:hover)]:hover:bg-accent/40 sm:px-5"
      >
        <Settings
          class="size-4 shrink-0 text-muted-foreground transition-colors group-focus-visible:text-foreground [@media(hover:hover)]:group-hover:text-foreground"
          strokeWidth={1.75}
        />
        <span class="min-w-0 flex-1">
          <span class="block text-sm font-medium">General</span>
          <span class="mt-px block truncate text-[13px] text-muted-foreground">
            Banner and appearance
          </span>
        </span>
        <ChevronRight
          class="size-3.5 shrink-0 text-muted-foreground/70 transition-colors group-focus-visible:text-foreground [@media(hover:hover)]:group-hover:text-foreground"
        />
      </a>
      <div class="border-t border-border/70"></div>
      <a
        href={`/settings/circle/${slug}/access`}
        onclick={(event) => navigateWithinSettings(event, `/settings/circle/${slug}/access`)}
        class="group flex items-center gap-3.5 px-4 py-4 transition-colors active:bg-muted focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [@media(hover:hover)]:hover:bg-accent/40 sm:px-5"
      >
        <Lock
          class="size-4 shrink-0 text-muted-foreground transition-colors group-focus-visible:text-foreground [@media(hover:hover)]:group-hover:text-foreground"
          strokeWidth={1.75}
        />
        <span class="min-w-0 flex-1">
          <span class="block text-sm font-medium">Access</span>
          <span class="mt-px block truncate text-[13px] text-muted-foreground">
            Visibility and permissions
          </span>
        </span>
        <ChevronRight
          class="size-3.5 shrink-0 text-muted-foreground/70 transition-colors group-focus-visible:text-foreground [@media(hover:hover)]:group-hover:text-foreground"
        />
      </a>
      <div class="border-t border-border/70"></div>
      <a
        href={`/settings/circle/${slug}/members`}
        onclick={(event) => navigateWithinSettings(event, `/settings/circle/${slug}/members`)}
        class="group flex items-center gap-3.5 px-4 py-4 transition-colors active:bg-muted focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [@media(hover:hover)]:hover:bg-accent/40 sm:px-5"
      >
        <Users
          class="size-4 shrink-0 text-muted-foreground transition-colors group-focus-visible:text-foreground [@media(hover:hover)]:group-hover:text-foreground"
          strokeWidth={1.75}
        />
        <span class="min-w-0 flex-1">
          <span class="block text-sm font-medium">Members</span>
          <span class="mt-px block truncate text-[13px] text-muted-foreground">
            Manage circle members
          </span>
        </span>
        <span class="ml-auto text-[13px] tabular-nums text-muted-foreground">{memberCount}</span>
        <ChevronRight
          class="size-3.5 shrink-0 text-muted-foreground/70 transition-colors group-focus-visible:text-foreground [@media(hover:hover)]:group-hover:text-foreground"
        />
      </a>
      {#if memoryFeature.current}
        <div class="border-t border-border/70"></div>
        <a
          href={`/settings/circle/${slug}/memory`}
          onclick={(event) => navigateWithinSettings(event, `/settings/circle/${slug}/memory`)}
          class="group flex items-center gap-3.5 px-4 py-4 transition-colors active:bg-muted focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [@media(hover:hover)]:hover:bg-accent/40 sm:px-5"
        >
          <Brain
            class="size-4 shrink-0 text-muted-foreground transition-colors group-focus-visible:text-foreground [@media(hover:hover)]:group-hover:text-foreground"
            strokeWidth={1.75}
          />
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-medium">Memory</span>
            <span class="mt-px block truncate text-[13px] text-muted-foreground">
              What agents remember
            </span>
          </span>
          <ChevronRight
            class="size-3.5 shrink-0 text-muted-foreground/70 transition-colors group-focus-visible:text-foreground [@media(hover:hover)]:group-hover:text-foreground"
          />
        </a>
      {/if}
      {#if extrasFeature.current}
        <div class="border-t border-border/70"></div>
        <a
          href={`/settings/circle/${slug}/integrations`}
          onclick={(event) =>
            navigateWithinSettings(event, `/settings/circle/${slug}/integrations`)}
          class="group flex items-center gap-3.5 px-4 py-4 transition-colors active:bg-muted focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [@media(hover:hover)]:hover:bg-accent/40 sm:px-5"
        >
          <Blocks
            class="size-4 shrink-0 text-muted-foreground transition-colors group-focus-visible:text-foreground [@media(hover:hover)]:group-hover:text-foreground"
            strokeWidth={1.75}
          />
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-medium">Integrations</span>
            <span class="mt-px block truncate text-[13px] text-muted-foreground">
              Link GitHub repositories, Linear teams and Granola folders to this circle
            </span>
          </span>
          <ChevronRight
            class="size-3.5 shrink-0 text-muted-foreground/70 transition-colors group-focus-visible:text-foreground [@media(hover:hover)]:group-hover:text-foreground"
          />
        </a>
      {/if}
    </nav>

    <CircleSettingsDangerZone
      teamId={circle.id}
      isOwner={circlePermissions.hasRole("owner")}
      name={circle.name}
      {slug}
      visibility={circle.visibility}
    />
  </section>
{/if}
