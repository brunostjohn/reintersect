<script lang="ts">
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { queries } from "@reintersect/backend/zero";
  import { Badge } from "@reintersect/ui";
  import { getSettingsNavigation } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroQuery } from "$lib/components/zero";

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());

  const isAdminOrOwner = $derived(
    meMemberQuery.current?.role === "admin" || meMemberQuery.current?.role === "owner",
  );

  const pendingInvitationsQuery = useZeroQuery(() =>
    isAdminOrOwner ? queries.orgs.pendingInvitations({ search: undefined }) : undefined,
  );

  const pendingInvitesCount = $derived(pendingInvitationsQuery.current?.length ?? 0);

  const settingsGroups = $derived(getSettingsNavigation({ isAdminOrOwner, pendingInvitesCount }));
</script>

<section class="mx-auto flex h-full max-w-screen-lg flex-col gap-8 px-4 py-6 sm:px-8 lg:hidden">
  <div class="space-y-1">
    <h1 class="text-2xl font-semibold tracking-tight">Settings</h1>
    <p class="text-sm text-muted-foreground">Choose what you want to manage.</p>
  </div>

  <div class="space-y-8">
    {#each settingsGroups as group (group.id)}
      {#if group.subsections.length > 0}
        <nav aria-label={`${group.name} settings`} class="space-y-3">
          <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {group.name}
          </h2>
          <div class="overflow-hidden rounded-xl border bg-card">
            {#each group.subsections as subsection, index (subsection.id)}
              <a
                href={subsection.mobileHref ?? subsection.href}
                class="flex min-h-14 items-center gap-3 px-4 text-sm font-medium transition-colors [-webkit-tap-highlight-color:transparent] hover:text-foreground focus-visible:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              >
                <subsection.icon class="size-4 text-muted-foreground" />
                <span>{subsection.name}</span>
                {#if subsection.badge}
                  <Badge variant="secondary" class="ml-auto">{subsection.badge}</Badge>
                {:else}
                  <ChevronRight class="ml-auto size-4 text-muted-foreground" />
                {/if}
              </a>
              {#if index < group.subsections.length - 1}
                <div class="ml-11 border-t"></div>
              {/if}
            {/each}
          </div>
        </nav>
      {/if}
    {/each}
  </div>
</section>
