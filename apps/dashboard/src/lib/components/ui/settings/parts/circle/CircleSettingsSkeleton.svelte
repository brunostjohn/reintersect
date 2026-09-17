<script lang="ts">
  import { IsPhone, Skeleton } from "@reintersect/ui";
  import MembersTableLoading from "$lib/components/teams/membersTable/MembersTableLoading.svelte";

  interface Props {
    variant: "overview" | "general" | "access" | "members" | "memory";
  }

  const { variant }: Props = $props();

  const isPhone = new IsPhone();

  const overviewRows = ["general", "access", "members"];
  const memorySummaryLines = ["w-full", "w-11/12", "w-2/3"];
</script>

{#if variant === "overview"}
  <section
    class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-6 sm:px-10 lg:pt-11"
    aria-label="Loading circle settings overview"
    aria-busy="true"
  >
    <header class="mb-8 flex items-start justify-between gap-4">
      <div class="min-w-0 space-y-2">
        <div class="flex items-center gap-2.5">
          <Skeleton class="size-5 rounded-md" />
          <Skeleton class="h-5 w-36 max-w-[45vw]" />
        </div>
        <Skeleton class="h-3 w-48 max-w-[60vw]" />
      </div>
      <Skeleton class="mt-1 h-4 w-20 shrink-0" />
    </header>

    <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
      {#each overviewRows as row, index (row)}
        <div class="flex min-h-[73px] items-center gap-3.5 px-4 py-4 sm:px-5">
          <Skeleton class="size-4 shrink-0 rounded" />
          <div class="min-w-0 flex-1 space-y-2">
            <Skeleton class="h-4 w-24" />
            <Skeleton class="h-3 w-40 max-w-[55vw]" />
          </div>
          {#if row === "members"}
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
      <Skeleton class="mb-2.5 h-4 w-24" />
      <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
        <div class="flex min-h-[73px] items-center justify-between gap-4 px-4 py-4 sm:px-5">
          <div class="min-w-0 flex-1 space-y-2">
            <Skeleton class="h-4 w-24" />
            <Skeleton class="h-3 w-56 max-w-[60vw]" />
          </div>
          <Skeleton class="h-8 w-24 shrink-0 rounded-md" />
        </div>
      </div>
    </div>
  </section>
{:else}
  <section
    class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-4 sm:px-10 lg:pt-11"
    aria-label={`Loading circle ${variant} settings`}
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
