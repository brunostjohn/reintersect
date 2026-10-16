<script lang="ts">
  import type { AppDetail } from "./types";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import FileCode2 from "@lucide/svelte/icons/file-code-2";
  import Globe from "@lucide/svelte/icons/globe";
  import History from "@lucide/svelte/icons/history";
  import Package from "@lucide/svelte/icons/package";
  import ScrollText from "@lucide/svelte/icons/scroll-text";
  import Send from "@lucide/svelte/icons/send";
  import Settings from "@lucide/svelte/icons/settings";
  import Variable from "@lucide/svelte/icons/variable";
  import { m } from "@reintersect/copy/messages";
  import { Array } from "effect";
  import { resolve } from "$app/paths";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";

  interface Props {
    app: AppDetail;
  }

  interface SectionRow {
    section:
      | "general"
      | "manifest"
      | "environment"
      | "domains"
      | "versions"
      | "deliveries"
      | "logs"
      | "installs";
    icon: typeof Settings;
    title: string;
    description: string;
    count?: number;
  }

  const { app }: Props = $props();

  const unverifiedDomains = $derived(
    Array.filter(app.domains, ({ verifiedAt }) => verifiedAt == null).length,
  );
  const rows = $derived<SectionRow[]>([
    {
      section: "general",
      icon: Settings,
      title: m.apps_section_general_title(),
      description: m.apps_section_general_description(),
    },
    {
      section: "manifest",
      icon: FileCode2,
      title: m.apps_section_manifest_title(),
      description: m.apps_section_manifest_description(),
    },
    {
      section: "environment",
      icon: Variable,
      title: m.apps_section_environment_title(),
      description: m.apps_section_environment_description(),
    },
    {
      section: "domains",
      icon: Globe,
      title: m.apps_section_domains_title(),
      description:
        unverifiedDomains > 0
          ? m.apps_section_domains_unverified({ count: unverifiedDomains })
          : m.apps_section_domains_description(),
      count: app.domains.length > 0 ? app.domains.length : undefined,
    },
    {
      section: "versions",
      icon: History,
      title: m.apps_section_versions_title(),
      description: m.apps_section_versions_description(),
      count: app.versions.length > 0 ? app.versions.length : undefined,
    },
    {
      section: "deliveries",
      icon: Send,
      title: m.apps_section_deliveries_title(),
      description: m.apps_section_deliveries_description(),
    },
    ...(app.hosting === "Hosted"
      ? [
          {
            section: "logs" as const,
            icon: ScrollText,
            title: m.apps_section_logs_title(),
            description: m.apps_section_logs_description(),
          },
        ]
      : []),
    {
      section: "installs",
      icon: Package,
      title: m.apps_section_installs_title(),
      description: m.apps_section_installs_description(),
      count: app.installs.length > 0 ? app.installs.length : undefined,
    },
  ]);
</script>

<nav
  aria-label={m.apps_sections_label({ name: app.name })}
  class="overflow-hidden rounded-xl border border-muted-foreground/20"
>
  {#each rows as row, index (row.section)}
    {@const href = resolve(`/settings/developer/apps/${app.id}/${row.section}`)}
    {#if index > 0}
      <div class="border-t border-border/70"></div>
    {/if}
    <a
      {href}
      onclick={(event) => navigateWithinSettings(event, href)}
      class="group flex items-center gap-3.5 px-4 py-4 transition-colors active:bg-muted focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5 [@media(hover:hover)]:hover:bg-accent/40"
    >
      <row.icon
        class="size-4 shrink-0 text-muted-foreground transition-colors group-focus-visible:text-foreground [@media(hover:hover)]:group-hover:text-foreground"
        strokeWidth={1.75}
        aria-hidden="true"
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
        aria-hidden="true"
      />
    </a>
  {/each}
</nav>
