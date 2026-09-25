<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { IsPhone, Skeleton } from "@reintersect/ui";
  import MembersTableLoading from "$lib/components/teams/membersTable/MembersTableLoading.svelte";
  import CustomEmojiSkeletonRows from "$lib/components/ui/settings/parts/emoji/CustomEmojiSkeletonRows.svelte";
  import { useAgentMemoryFeature, useMemoryExtrasFeature } from "$lib/hooks";

  interface Props {
    variant:
      | "overview"
      | "general"
      | "access"
      | "members"
      | "memory"
      | "emoji"
      | "notifications"
      | "apps";
    canManage?: boolean;
  }

  const { variant, canManage = true }: Props = $props();

  const isPhone = new IsPhone();
  const memoryFeature = useAgentMemoryFeature();
  const extrasFeature = useMemoryExtrasFeature();

  const memorySummaryLines = ["w-full", "w-11/12", "w-2/3"];
  const notificationModeRows = [
    { key: "all", title: "w-24", subtitle: "w-36" },
    { key: "relevant", title: "w-28", subtitle: "w-52" },
  ];
  const appRows = ["first", "second", "third"];
  const overviewRows = $derived([
    ...(canManage
      ? [
          { key: "general", subtitle: "w-36" },
          { key: "access", subtitle: "w-44" },
          { key: "members", subtitle: "w-40", counted: true },
        ]
      : []),
    { key: "emoji", subtitle: "w-44", counted: true },
    { key: "notifications", subtitle: "w-40" },
    { key: "apps", subtitle: "w-48", counted: true },
    ...(memoryFeature.current ? [{ key: "memory", subtitle: "w-36" }] : []),
    ...(canManage && extrasFeature.current ? [{ key: "integrations", subtitle: "w-64" }] : []),
  ]);
</script>

{#snippet textLine(typeClass: string, barClass: string)}
  <span class="block {typeClass}">
    <Skeleton class="inline-block align-middle {barClass}" />
  </span>
{/snippet}

{#if variant === "overview"}
  <section
    class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-6 sm:px-10 lg:pt-11"
    aria-label={m.settings_circle_skeleton_overview_label()}
    aria-busy="true"
  >
    <header class="mb-8 flex items-start justify-between gap-4">
      <div class="min-w-0 space-y-1">
        <div class="flex min-w-0 items-center gap-2.5">
          {@render textLine("shrink-0 text-[22px] leading-none", "size-5 rounded-md")}
          {@render textLine("min-w-0 text-xl", "h-5 w-36 max-w-[45vw]")}
        </div>
        {@render textLine("text-[13px] sm:text-[13.5px]", "h-3 w-48 max-w-[60vw]")}
      </div>
      <Skeleton class="mt-1 h-4 w-20 shrink-0" />
    </header>

    <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
      {#each overviewRows as row, index (row.key)}
        <div class="flex items-center gap-3.5 px-4 py-4 sm:px-5">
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
      <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
        <div class="px-4 py-4 sm:px-5">
          <div class="space-y-2">
            <Skeleton class="h-4 w-16" />
            <Skeleton class="h-3 w-64 max-w-[75vw]" />
          </div>
          <Skeleton class="mt-3 aspect-[3_/_1] h-auto w-full rounded-lg sm:aspect-[44_/_9]" />
          <Skeleton class="mt-2 h-3 w-44" />
        </div>
      </div>
    {:else if variant === "access"}
      <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
        <div class="flex min-h-[73px] items-center gap-4 px-4 py-4 sm:px-5">
          <div class="min-w-0 flex-1 space-y-2">
            <Skeleton class="h-4 w-28" />
            <Skeleton class="h-3 w-60 max-w-[55vw]" />
          </div>
          <Skeleton class="h-9 w-24 shrink-0 rounded-md" />
        </div>
      </div>
    {:else if variant === "emoji"}
      <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
        <CustomEmojiSkeletonRows />
      </div>
    {:else if variant === "notifications"}
      <Skeleton class="mb-2 h-4 w-28" />
      <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
        {#each notificationModeRows as row, index (row.key)}
          {#if index > 0}
            <div class="border-t border-border/70"></div>
          {/if}
          <div class="flex items-center gap-4 px-4 py-4 sm:px-5">
            <div class="min-w-0 flex-1">
              {@render textLine("text-sm", `h-3.5 ${row.title}`)}
              {@render textLine("mt-px text-[13px]", `h-3 ${row.subtitle} max-w-[55vw]`)}
            </div>
            <Skeleton class="size-4 shrink-0 rounded-full" />
          </div>
        {/each}
      </div>

      <div class="mt-8 overflow-hidden rounded-xl border border-muted-foreground/20">
        <div class="flex items-center gap-4 px-4 py-4 sm:px-5">
          <div class="min-w-0 flex-1">
            {@render textLine("text-sm", "h-3.5 w-32")}
            {@render textLine("mt-px text-[13px]", "h-3 w-64 max-w-[55vw]")}
          </div>
          <Skeleton class="h-6 w-11 shrink-0 rounded-full" />
        </div>
      </div>
    {:else if variant === "apps"}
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
      <div class="flex items-center gap-3 pb-4">
        <Skeleton class="h-9 min-w-0 flex-1 rounded-md md:max-w-80" />
        <Skeleton class="h-9 w-28 shrink-0 rounded-md" />
      </div>

      <MembersTableLoading isPhone={isPhone.current} />

      <div class="mt-3 hidden justify-end gap-2 md:flex">
        <Skeleton class="h-8 w-20 rounded-md" />
        <Skeleton class="h-8 w-14 rounded-md" />
      </div>
    {/if}
  </section>
{/if}
