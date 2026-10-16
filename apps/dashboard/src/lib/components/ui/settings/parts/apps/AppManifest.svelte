<script lang="ts">
  import type { AppManifestSummary } from "./appManifest";
  import type { AppVersion } from "./types";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { Collapsible } from "@reintersect/ui";
  import { Option } from "effect";
  import McpSnippet from "$lib/components/ui/settings/parts/mcp/McpSnippet.svelte";
  import AppPage from "./AppPage.svelte";
  import { formatAppDate, VERSION_STATUS_LABELS } from "./appLabels";
  import { appManifestSummary, currentAppVersion } from "./appManifest";

  interface Props {
    appId: string;
  }

  interface ManifestItem {
    readonly key: string;
    readonly title: string;
    readonly code?: string;
    readonly tags?: ReadonlyArray<string>;
  }

  // i18n-ignore: shell command
  const DEV_COMMAND = "npx reintersect dev";

  const { appId }: Props = $props();

  const groupsOf = (manifest: AppManifestSummary) => [
    {
      title: m.apps_manifest_blocks(),
      items: manifest.blocks.map(
        (block): ManifestItem => ({
          key: block.type,
          title: block.title,
          code: block.type,
          tags: block.insertable ? [m.apps_manifest_insertable()] : [],
        }),
      ),
    },
    {
      title: m.apps_manifest_references(),
      items: manifest.references.map(
        (reference): ManifestItem => ({
          key: reference.kind,
          title: reference.title,
          code: reference.kind,
        }),
      ),
    },
    {
      title: m.apps_manifest_message_actions(),
      items: manifest.messageActions.map(
        (action): ManifestItem => ({ key: action.id, title: action.label, code: action.id }),
      ),
    },
    {
      title: m.apps_manifest_env(),
      items: manifest.env.map(
        (variable): ManifestItem => ({
          key: variable.key,
          title: variable.key,
          tags: [
            ...(variable.required ? [m.apps_manifest_required()] : []),
            ...(variable.secret ? [m.apps_env_secret_tag()] : []),
          ],
        }),
      ),
    },
  ];

  const identifierGroupsOf = (manifest: AppManifestSummary) => [
    { title: m.apps_manifest_scopes(), values: manifest.scopes },
    { title: m.apps_manifest_events(), values: manifest.events },
    { title: m.apps_manifest_egress_hosts(), values: manifest.egressHosts },
    { title: m.apps_manifest_domains(), values: manifest.domains },
  ];

  const versionLine = (version: AppVersion) =>
    m.apps_manifest_version_line({
      number: version.number,
      status: VERSION_STATUS_LABELS[version.status](),
      date: formatAppDate(version.publishedAt ?? version.createdAt),
    });
</script>

{#snippet identifiers(title: string, values: ReadonlyArray<string>)}
  <div class="px-4 py-3.5 sm:px-5">
    <h3 class="text-[13px] font-medium">{title}</h3>
    {#if values.length === 0}
      <p class="mt-1 text-[13px] text-muted-foreground">{m.apps_manifest_none()}</p>
    {:else}
      <ul class="mt-2 flex flex-wrap gap-1.5">
        {#each values as value (value)}
          <li>
            <code class="rounded-md bg-muted/60 px-1.5 py-0.5 font-mono text-xs">{value}</code>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
{/snippet}

<AppPage
  {appId}
  title={m.apps_section_manifest_title()}
  description={m.apps_manifest_description()}
>
  {#snippet children(app)}
    {@const version = currentAppVersion(app.versions)}
    {#if Option.isNone(version)}
      <div class="rounded-xl border border-muted-foreground/20 px-5 py-8 sm:px-8">
        <h2 class="text-sm font-medium">{m.apps_manifest_empty_title()}</h2>
        <p class="mt-1 max-w-md text-[13px] text-muted-foreground">
          {m.apps_manifest_empty_description()}
        </p>
        <div class="mt-5 max-w-md">
          <McpSnippet code={DEV_COMMAND} label={m.apps_manifest_copy_dev_command()} />
        </div>
      </div>
    {:else}
      {@const summary = appManifestSummary(version.value)}
      <p class="mb-4 text-[13px] text-muted-foreground">{versionLine(version.value)}</p>

      {#if Option.isSome(summary)}
        <div
          class="divide-y divide-muted-foreground/20 overflow-hidden rounded-xl border border-muted-foreground/20"
        >
          {#each identifierGroupsOf(summary.value) as group (group.title)}
            {@render identifiers(group.title, group.values)}
          {/each}
          {#each groupsOf(summary.value) as group (group.title)}
            <div class="px-4 py-3.5 sm:px-5">
              <h3 class="text-[13px] font-medium">{group.title}</h3>
              {#if group.items.length === 0}
                <p class="mt-1 text-[13px] text-muted-foreground">{m.apps_manifest_none()}</p>
              {:else}
                <ul class="mt-2 space-y-1.5">
                  {#each group.items as item (item.key)}
                    <li class="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
                      <span class="min-w-0 truncate">{item.title}</span>
                      {#if item.code && item.code !== item.title}
                        <code class="font-mono text-xs text-muted-foreground">{item.code}</code>
                      {/if}
                      {#each item.tags ?? [] as tag (tag)}
                        <span
                          class="rounded-full border border-muted-foreground/30 px-1.5 text-[11px] font-medium leading-4 text-muted-foreground"
                          >{tag}</span
                        >
                      {/each}
                    </li>
                  {/each}
                </ul>
              {/if}
            </div>
          {/each}
        </div>
      {:else}
        <p class="text-[13px] text-muted-foreground" role="status">
          {m.apps_manifest_unreadable()}
        </p>
      {/if}

      <Collapsible.Root class="mt-4">
        <Collapsible.Trigger
          class="group inline-flex h-8 items-center gap-1.5 rounded-md text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown
            class="size-3.5 transition-transform group-data-[state=open]:rotate-180"
            aria-hidden="true"
          />
          {m.apps_manifest_show_json()}
        </Collapsible.Trigger>
        <Collapsible.Content>
          <pre
            class="mt-2 max-h-[28rem] overflow-auto rounded-lg border border-muted-foreground/15 bg-muted px-4 py-3 font-mono text-xs leading-relaxed"
          >{JSON.stringify(
              version.value.manifest,
              null,
              2,
            )}</pre>
        </Collapsible.Content>
      </Collapsible.Root>
    {/if}
  {/snippet}
</AppPage>
