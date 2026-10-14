<script lang="ts">
  import type { CircleJoinPolicy, TeamKind } from "@reintersect/effect/schema";
  import type { CircleSettingsSection } from "./circleSettingsSections";
  import { m } from "@reintersect/copy/messages";
  import {
    ChatNotificationModeSchema,
    isEveryoneCircle,
    TeamKindSchema,
  } from "@reintersect/effect/schema";
  import { Skeleton } from "@reintersect/ui";
  import { Array } from "effect";
  import CircleStatusesSkeleton from "$lib/components/circleChat/settings/CircleStatusesSkeleton.svelte";
  import { CIRCLE_NOTIFICATION_MODES } from "$lib/components/teams/circleNotificationCopy";
  import CustomEmojiSkeletonRows from "$lib/components/ui/settings/parts/emoji/CustomEmojiSkeletonRows.svelte";
  import MemberListSkeleton from "$lib/components/ui/settings/parts/members/MemberListSkeleton.svelte";
  import { useAgentMemoryFeature, useMemoryExtrasFeature } from "$lib/hooks";
  import { circleSettingsSections } from "./circleSettingsSections";

  interface SkeletonCircle {
    readonly kind: TeamKind;
    readonly external: boolean;
    readonly visibility: string;
    readonly joinPolicy: CircleJoinPolicy;
  }

  interface OverviewSkeletonRow {
    readonly subtitle: string;
    readonly counted?: boolean;
  }

  interface Props {
    variant:
      | "overview"
      | "general"
      | "access"
      | "members"
      | "memory"
      | "emoji"
      | "notifications"
      | "statuses"
      | "webhooks";
    canManage?: boolean;
    chatEnabled?: boolean;
    circle?: SkeletonCircle;
  }

  const { variant, canManage = true, chatEnabled = false, circle }: Props = $props();

  const OVERVIEW_ROWS: Record<CircleSettingsSection, OverviewSkeletonRow> = {
    general: { subtitle: "w-36" },
    access: { subtitle: "w-44" },
    members: { subtitle: "w-40", counted: true },
    connections: { subtitle: "w-52" },
    emoji: { subtitle: "w-44", counted: true },
    notifications: { subtitle: "w-40" },
    statuses: { subtitle: "w-48" },
    webhooks: { subtitle: "w-48", counted: true },
    memory: { subtitle: "w-36" },
    integrations: { subtitle: "w-64" },
  };
  const OPTION_WIDTHS = [
    { title: "w-24", subtitle: "w-36" },
    { title: "w-28", subtitle: "w-52" },
    { title: "w-20", subtitle: "w-44" },
  ];
  const LEGACY_NOTIFICATION_MODES = Array.map(CIRCLE_NOTIFICATION_MODES, ({ value }) => value);
  const memorySummaryLines = ["w-full", "w-11/12", "w-2/3"];
  const appRows = ["first", "second", "third"];

  const memoryFeature = useAgentMemoryFeature();
  const extrasFeature = useMemoryExtrasFeature();

  const circleChat = $derived(chatEnabled ? (circle?.kind ?? "chat") : "unavailable");
  const overviewRows = $derived(
    Array.map(
      circleSettingsSections({
        canManage,
        connections: circle?.external === true,
        chat: circleChat === "chat",
        memory: memoryFeature.current,
        integrations: extrasFeature.current,
      }),
      (section) => ({ key: section, ...OVERVIEW_ROWS[section] }),
    ),
  );
  const joinRow = $derived.by(() => {
    if (circle && isEveryoneCircle(circle)) return "everyone";
    if (circle?.visibility === "private") return "none";

    return "toggle";
  });
</script>

{#snippet textLine(typeClass: string, barClass: string)}
  <span class="block {typeClass}">
    <Skeleton class="inline-block align-middle {barClass}" />
  </span>
{/snippet}

{#snippet optionRows(options: ReadonlyArray<string>)}
  <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
    {#each options as option, index (option)}
      {@const widths = OPTION_WIDTHS[index % OPTION_WIDTHS.length]}
      {#if index > 0}
        <div class="border-t border-border/70"></div>
      {/if}
      <div
        class="flex items-center gap-4 px-4 py-4 sm:px-5"
        data-testid="circle-settings-skeleton-option"
      >
        <div class="min-w-0 flex-1">
          {@render textLine("text-sm", `h-3.5 ${widths.title}`)}
          {@render textLine("mt-px text-[13px]", `h-3 ${widths.subtitle} max-w-[55vw]`)}
        </div>
        <Skeleton class="size-4 shrink-0 rounded-full" />
      </div>
    {/each}
  </div>
{/snippet}

{#if variant === "overview"}
  <section
    class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-6 sm:px-10 lg:pt-11"
    aria-label={m.settings_circle_skeleton_overview_label()}
    aria-busy="true"
  >
    <header class="mb-8 flex items-center justify-between gap-4">
      <div class="flex min-w-0 items-center gap-3">
        <Skeleton class="size-10 shrink-0 rounded-lg" />
        <div class="min-w-0">
          {@render textLine("text-xl", "h-5 w-36 max-w-[45vw]")}
          {@render textLine("text-[13px] sm:text-[13.5px]", "h-3 w-48 max-w-[60vw]")}
        </div>
      </div>
      <Skeleton class="h-4 w-20 shrink-0" />
    </header>

    <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
      {#each overviewRows as row, index (row.key)}
        <div
          class="flex items-center gap-3.5 px-4 py-4 sm:px-5"
          data-testid="circle-settings-skeleton-row"
        >
          <Skeleton class="size-4 shrink-0 rounded" />
          <div class="min-w-0 flex-1">
            {@render textLine("text-sm", "h-3.5 w-24")}
            {@render textLine("mt-px text-[13px]", `h-3 ${row.subtitle} max-w-[55vw]`)}
          </div>
          {#if row.counted}
            <Skeleton class="h-3 w-6 shrink-0" />
          {/if}
          <Skeleton class="size-3.5 shrink-0 rounded" />
        </div>
        {#if index < overviewRows.length - 1}
          <div class="border-t border-border/70"></div>
        {/if}
      {/each}
    </div>

    <div class="mt-12">
      {@render textLine("mb-2.5 text-[13px] font-semibold", "h-3 w-24")}
      <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
        <div class="flex items-center justify-between gap-4 px-4 py-4 sm:px-5">
          <div class="min-w-0 flex-1">
            {@render textLine("text-sm", "h-3.5 w-24")}
            {@render textLine("mt-px text-[13px]", "h-3 w-56 max-w-[60vw]")}
          </div>
          <Skeleton class="h-8 w-24 shrink-0 rounded-md" />
        </div>
      </div>
    </div>
  </section>
{:else}
  <section
    class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-4 sm:px-10 lg:pt-11"
    aria-label={m.settings_circle_skeleton_page_label({ variant })}
    aria-busy="true"
  >
    <div class="mb-6 hidden h-8 items-center gap-1.5 lg:flex">
      <Skeleton class="size-3.5 shrink-0 rounded" />
      <Skeleton class="size-4 shrink-0 rounded" />
      <Skeleton class="h-3.5 w-28" />
    </div>

    <header class="mb-6 space-y-2">
      <Skeleton class="h-5 w-24" />
      <Skeleton class="h-3 w-80 max-w-[80vw]" />
    </header>

    {#if variant === "general"}
      <div class="space-y-4">
        {#if circle?.external !== true}
          <div
            class="@container overflow-hidden rounded-xl border border-muted-foreground/20"
            data-testid="circle-settings-skeleton-emoji"
          >
            <div class="flex items-center gap-4 px-4 py-4 @sm:px-5">
              <Skeleton class="size-12 shrink-0 rounded-lg" />
              <div class="min-w-0 flex-1">
                {@render textLine("text-sm", "h-3.5 w-14")}
                {@render textLine("mt-px text-[13px]", "h-3 w-64 max-w-[45vw]")}
              </div>
              <Skeleton class="h-8 w-[68px] shrink-0 rounded-md" />
            </div>
          </div>
        {/if}
        <div class="@container overflow-hidden rounded-xl border border-muted-foreground/20">
          <div class="px-4 py-4 @sm:px-5">
            <div class="space-y-2">
              <Skeleton class="h-4 w-16" />
              <Skeleton class="h-3 w-64 max-w-[75vw]" />
            </div>
            <Skeleton class="mt-3 aspect-[3_/_1] h-auto w-full rounded-lg @sm:aspect-[44_/_9]" />
            <Skeleton class="mt-2 h-3 w-44" />
          </div>
        </div>
        <div class="@container overflow-hidden rounded-xl border border-muted-foreground/20">
          <div class="space-y-3 px-4 py-4 @sm:px-5">
            <div class="space-y-2">
              <Skeleton class="h-3.5 w-20" />
              <Skeleton class="h-3 w-56 max-w-[70vw]" />
            </div>
            <Skeleton class="h-[98px] w-full rounded-md" />
            <Skeleton class="h-3 w-12" />
          </div>
        </div>
      </div>

      {#if circleChat !== "unavailable"}
        <div class="mt-8">
          <Skeleton class="mb-2 h-4 w-20" />
          {@render optionRows(TeamKindSchema.literals)}
        </div>
      {/if}
    {:else if variant === "access"}
      <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
        <div class="flex min-h-[73px] items-center gap-4 px-4 py-4 sm:px-5">
          <div class="min-w-0 flex-1 space-y-2">
            <Skeleton class="h-4 w-28" />
            <Skeleton class="h-3 w-60 max-w-[55vw]" />
          </div>
          <Skeleton class="h-9 w-24 shrink-0 rounded-md" />
        </div>
        {#if joinRow !== "none"}
          <div class="flex items-center gap-4 border-t border-border/70 px-4 py-4 sm:px-5">
            <div class="min-w-0 flex-1 space-y-2">
              <Skeleton class="h-4 w-36" />
              <Skeleton class="h-3 w-64 max-w-[55vw]" />
            </div>
            {#if joinRow === "toggle"}
              <Skeleton class="h-6 w-11 shrink-0 rounded-full" />
            {/if}
          </div>
        {/if}
      </div>
    {:else if variant === "emoji"}
      <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
        <CustomEmojiSkeletonRows />
      </div>
    {:else if variant === "notifications"}
      <Skeleton class="mb-2 h-4 w-28" />
      {#if circleChat === "chat"}
        {@render optionRows(ChatNotificationModeSchema.literals)}
        {@render textLine("mt-2.5 text-[13px]", "h-3 w-72 max-w-[70vw]")}
      {:else}
        {@render optionRows(LEGACY_NOTIFICATION_MODES)}
      {/if}

      <div class="mt-8 overflow-hidden rounded-xl border border-muted-foreground/20">
        <div class="flex items-center gap-4 px-4 py-4 sm:px-5">
          <div class="min-w-0 flex-1">
            {@render textLine("text-sm", "h-3.5 w-32")}
            {@render textLine("mt-px text-[13px]", "h-3 w-64 max-w-[55vw]")}
          </div>
          <Skeleton class="h-6 w-11 shrink-0 rounded-full" />
        </div>
      </div>
    {:else if variant === "statuses"}
      <CircleStatusesSkeleton />
    {:else if variant === "webhooks"}
      <div class="mb-4 flex justify-end">
        <Skeleton class="h-10 w-40 rounded-md" />
      </div>

      <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
        {#each appRows as row, index (row)}
          <div
            class={[
              "flex h-14 items-center gap-3 px-4 sm:px-5",
              index > 0 && "border-t border-border/70",
            ]}
          >
            <Skeleton class="size-8 shrink-0 rounded-full" />
            <div class="min-w-0 flex-1 space-y-1.5">
              <Skeleton class="h-3.5 w-32" />
              <Skeleton class="h-3 w-48 max-w-[50vw]" />
            </div>
            <Skeleton class="h-5 w-16 shrink-0 rounded-full" />
          </div>
        {/each}
      </div>
    {:else if variant === "memory"}
      <div class="mb-4 space-y-2">
        <Skeleton class="h-4 w-40" />
        <Skeleton class="h-3 w-64 max-w-[70vw]" />
      </div>

      <div
        class="min-h-32 overflow-hidden rounded-xl border border-muted-foreground/20 px-4 py-4 sm:px-5"
      >
        <div class="space-y-2.5">
          {#each memorySummaryLines as line (line)}
            <Skeleton class="h-4 {line}" />
          {/each}
        </div>
        <Skeleton class="mt-5 h-3 w-28" />
      </div>
    {:else}
      <div class="@container/settings-toolbar mb-3">
        <div
          class="flex flex-wrap items-center gap-x-2 gap-y-3 @[36rem]/settings-toolbar:flex-nowrap"
        >
          <span class="mr-auto block h-5 text-[13px] leading-5">
            <Skeleton class="inline-block h-3 w-16 align-middle" />
          </span>
          <Skeleton class="h-8 w-20 shrink-0 rounded-md" />
          <Skeleton
            class="order-last h-9 w-full rounded-md @[36rem]/settings-toolbar:order-none @[36rem]/settings-toolbar:h-8 @[36rem]/settings-toolbar:w-64"
          />
        </div>
      </div>

      <MemberListSkeleton label={m.circles_members_loading()} framed />
    {/if}
  </section>
{/if}
