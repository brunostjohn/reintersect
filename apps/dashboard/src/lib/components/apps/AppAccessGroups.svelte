<script lang="ts">
  import type { AppAccessAction, AppAccessListing, AppAccessVariant } from "./types";
  import BadgeCheck from "@lucide/svelte/icons/badge-check";
  import Bell from "@lucide/svelte/icons/bell";
  import Blocks from "@lucide/svelte/icons/blocks";
  import Bot from "@lucide/svelte/icons/bot";
  import Check from "@lucide/svelte/icons/check";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import Eye from "@lucide/svelte/icons/eye";
  import Globe from "@lucide/svelte/icons/globe";
  import KeyRound from "@lucide/svelte/icons/key-round";
  import Link from "@lucide/svelte/icons/link";
  import MessageSquareMore from "@lucide/svelte/icons/message-square-more";
  import MousePointerClick from "@lucide/svelte/icons/mouse-pointer-click";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Server from "@lucide/svelte/icons/server";
  import SquareSlash from "@lucide/svelte/icons/square-slash";
  import Tag from "@lucide/svelte/icons/tag";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Option } from "effect";
  import { useAgentNoun } from "$lib/preferences";
  import AppAccessGroup from "./AppAccessGroup.svelte";
  import AppAccessItem from "./AppAccessItem.svelte";
  import { agentToolGroupsOf, blockActionGroupsOf, showsActionName } from "./appAccess";
  import {
    ACTION_HINT_LABELS,
    actionHintOf,
    EVENT_LABELS,
    MESSAGE_ACTION_READS,
    SCOPE_LABELS,
  } from "./consentCopy";

  interface Props {
    appName: string;
    access: AppAccessListing;
    variant: AppAccessVariant;
    blockCatalog?: AppAccessListing["blocks"];
  }

  const { appName, access, variant, blockCatalog }: Props = $props();

  const HINT_QUALIFIERS = {
    readOnly: { icon: Eye, tone: "muted" },
    writes: { icon: Pencil, tone: "muted" },
    destructive: { icon: TriangleAlert, tone: "destructive" },
  } as const;

  const INSERTABLE_QUALIFIER = {
    label: m.apps_install_access_block_insertable(),
    icon: SquareSlash,
    tone: "muted",
  } as const;

  const VERIFIED_QUALIFIER = {
    label: m.apps_install_access_domain_verified(),
    icon: BadgeCheck,
    tone: "success",
  } as const;

  const UNVERIFIED_QUALIFIER = {
    label: m.apps_install_access_domain_unverified(),
    icon: CircleAlert,
    tone: "warning",
  } as const;

  const agentNoun = useAgentNoun();

  const catalog = $derived(blockCatalog ?? access.blocks);
  const actionGroups = $derived(blockActionGroupsOf(catalog, access.actions));
  const toolGroups = $derived(
    agentToolGroupsOf({ catalog, blocks: access.blocks, actions: access.actions }),
  );

  const hintQualifier = (action: AppAccessAction) => {
    const hint = actionHintOf(action);

    return { ...HINT_QUALIFIERS[hint], label: ACTION_HINT_LABELS[hint]() };
  };

  const domainQualifier = (verified: boolean | undefined) =>
    Option.getOrUndefined(
      Option.map(Option.fromNullable(verified), (known) =>
        known ? VERIFIED_QUALIFIER : UNVERIFIED_QUALIFIER,
      ),
    );
</script>

{#snippet statements(lines: ReadonlyArray<string>)}
  <ul class="flex flex-col gap-1.5">
    {#each lines as line (line)}
      <li class="flex gap-2 text-[13px] leading-5">
        <span class="flex h-5 shrink-0 items-center text-muted-foreground">
          <Check class="size-3.5" aria-hidden="true" />
        </span>
        <span class="min-w-0 text-pretty">{line}</span>
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet blockLabel(title: string)}
  <h4 class="text-xs font-medium leading-4 text-muted-foreground">{title}</h4>
{/snippet}

{#if access.scopes.length > 0}
  <AppAccessGroup
    icon={KeyRound}
    title={m.apps_install_access_scopes_title()}
    hint={m.apps_install_access_scopes_hint({ app: appName })}
    {variant}
  >
    {@render statements(access.scopes.map((scope) => SCOPE_LABELS[scope]()))}
  </AppAccessGroup>
{/if}

{#if access.blocks.length > 0}
  <AppAccessGroup
    icon={Blocks}
    title={m.apps_install_access_blocks_title()}
    hint={m.apps_install_access_blocks_hint({ app: appName })}
    {variant}
  >
    <ul class="flex flex-col gap-2">
      {#each access.blocks as block (block.type)}
        <AppAccessItem
          title={block.title}
          qualifier={block.insertable ? INSERTABLE_QUALIFIER : undefined}
        />
      {/each}
    </ul>
  </AppAccessGroup>
{/if}

{#if actionGroups.length > 0}
  <AppAccessGroup
    icon={MousePointerClick}
    title={m.apps_install_access_actions_title()}
    hint={m.apps_install_access_actions_hint()}
    {variant}
  >
    <div class="flex flex-col gap-4">
      {#each actionGroups as group (group.type)}
        <div class="flex flex-col gap-2">
          {@render blockLabel(group.title)}
          <ul class="flex flex-col gap-2.5">
            {#each group.actions as action (action.name)}
              <AppAccessItem
                title={action.title}
                code={showsActionName(action) ? action.name : undefined}
                description={action.description}
                qualifier={hintQualifier(action)}
              />
            {/each}
          </ul>
        </div>
      {/each}
    </div>
  </AppAccessGroup>
{/if}

{#if access.messageActions.length > 0}
  <AppAccessGroup
    icon={MessageSquareMore}
    title={m.apps_install_access_message_actions_title()}
    hint={m.apps_install_access_message_actions_hint()}
    {variant}
  >
    <ul class="flex flex-col gap-2">
      {#each access.messageActions as action (action.id)}
        <AppAccessItem title={action.label} note={MESSAGE_ACTION_READS[action.context]()} />
      {/each}
    </ul>
  </AppAccessGroup>
{/if}

{#if access.references.length > 0}
  <AppAccessGroup
    icon={Tag}
    title={m.apps_install_access_references_title()}
    hint={m.apps_install_access_references_hint({ app: appName })}
    {variant}
  >
    <ul class="flex flex-col gap-2">
      {#each access.references as reference (reference.kind)}
        <AppAccessItem title={reference.title} />
      {/each}
    </ul>
  </AppAccessGroup>
{/if}

{#if access.domains.length > 0}
  <AppAccessGroup
    icon={Link}
    title={m.apps_install_access_domains_title()}
    hint={m.apps_install_access_domains_hint({ app: appName })}
    {variant}
  >
    <ul class="flex flex-col gap-2">
      {#each access.domains as { domain, verified } (domain)}
        <AppAccessItem title={domain} mono qualifier={domainQualifier(verified)} />
      {/each}
    </ul>
  </AppAccessGroup>
{/if}

{#if toolGroups.length > 0}
  <AppAccessGroup
    icon={Bot}
    title={m.apps_install_access_agent_tools_title({ nounTitle: agentNoun.title })}
    hint={m.apps_install_access_agent_tools_hint({
      app: appName,
      nounLowerPlural: agentNoun.lowerPlural,
    })}
    {variant}
  >
    <div class="flex flex-col gap-4">
      {#each toolGroups as group (group.type)}
        <div class="flex flex-col gap-2">
          {@render blockLabel(group.title)}
          <ul class="flex flex-col gap-2">
            {#if group.insertable}
              <AppAccessItem title={m.apps_install_access_agent_tool_prepare()} />
            {/if}
            {#each group.actions as action (action.name)}
              <AppAccessItem
                title={action.title}
                code={showsActionName(action) ? action.name : undefined}
                qualifier={hintQualifier(action)}
              />
            {/each}
          </ul>
        </div>
      {/each}
    </div>
  </AppAccessGroup>
{/if}

{#if access.mcpUrl !== null}
  <AppAccessGroup
    icon={Server}
    title={m.apps_install_access_mcp_title()}
    hint={m.apps_install_access_mcp_hint({ nounTitlePlural: agentNoun.titlePlural })}
    {variant}
  >
    <ul>
      <AppAccessItem title={access.mcpUrl} mono />
    </ul>
  </AppAccessGroup>
{/if}

{#if access.events.length > 0}
  <AppAccessGroup
    icon={Bell}
    title={m.apps_install_access_events_title()}
    hint={m.apps_install_access_events_hint({ app: appName })}
    {variant}
  >
    {@render statements(access.events.map((event) => EVENT_LABELS[event]()))}
  </AppAccessGroup>
{/if}

{#if access.egressHosts.length > 0}
  <AppAccessGroup
    icon={Globe}
    title={m.apps_install_access_network_title()}
    hint={m.apps_install_access_network_hint({ app: appName })}
    {variant}
  >
    <ul class="flex flex-col gap-2">
      {#each access.egressHosts as host (host)}
        <AppAccessItem title={host} mono />
      {/each}
    </ul>
  </AppAccessGroup>
{/if}
