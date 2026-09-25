<script lang="ts">
  import type { WorkspaceLinearTeam } from "@reintersect/effect/schema";
  import type { ConnectorLinkListChrome } from "./ConnectorLinkList.svelte";
  import type { ConnectorImportRow, ConnectorLinkState } from "./connectorRows";
  import { m } from "@reintersect/copy/messages";
  import ConnectorLinkList from "./ConnectorLinkList.svelte";
  import { orderByName } from "./connectorRows";
  import { resolveLinearTeamGlyph } from "./linearTeamIcon";

  const HEX_COLOR_PATTERN = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/iu;

  interface Props extends ConnectorLinkListChrome {
    teams: readonly WorkspaceLinearTeam[];
    linkedTeamIds: ReadonlySet<string>;
    linkScope: "circle" | "workspace";
    linkState: (externalId: string) => ConnectorLinkState;
    importFor: (externalId: string) => ConnectorImportRow | undefined;
  }

  const { teams, linkedTeamIds, linkScope, linkState, importFor, ...shared }: Props = $props();

  const subtitle = $derived(
    linkScope === "circle"
      ? m.settings_circle_linear_subtitle_circle()
      : m.settings_circle_linear_subtitle_workspace(),
  );
  const rows = $derived(
    orderByName(teams, (team) => [team.name, team.key]).map((team) => {
      const color = HEX_COLOR_PATTERN.test(team.color ?? "") ? team.color : null;
      const state = linkState(team.id);
      const linked = linkedTeamIds.has(team.id);
      const checked = linked || state.everyone;

      return {
        team,
        externalId: team.id,
        glyph: resolveLinearTeamGlyph({ icon: team.icon, key: team.key }),
        tileClass: color === null ? "bg-muted text-muted-foreground" : "team-tile",
        tileStyle: color === null ? undefined : `--team-color: ${color}`,
        checked,
        importRow: checked ? importFor(team.id) : undefined,
        inherited: state.everyone && linkScope === "circle",
        commentsBack: state.commentBack,
        showsCommentBack: linked || (state.everyone && linkScope === "workspace"),
        switchLabel:
          linkScope === "circle"
            ? m.settings_circle_linear_link_to_circle({ key: team.key, name: team.name })
            : m.settings_circle_linear_link_for_workspace({ key: team.key, name: team.name }),
      };
    }),
  );
</script>

<ConnectorLinkList
  {rows}
  title={m.settings_circle_linear_title()}
  {subtitle}
  failedLine={m.settings_circle_linear_failed()}
  emptyLine={m.settings_circle_linear_empty()}
  commentBackNoun={m.settings_circle_linear_comment_back_noun()}
  itemNoun={m.settings_circle_linear_item_noun()}
  itemNounPlural={m.settings_circle_linear_item_noun_plural()}
  skeletonPrimary="w-28"
  skeletonMeta="w-10"
  {...shared}
>
  {#snippet lead(row)}
    <span
      class="flex size-7 shrink-0 items-center justify-center rounded-md {row.tileClass}"
      style={row.tileStyle}
      aria-hidden="true"
    >
      {#if row.glyph.kind === "icon"}
        <row.glyph.component class="size-4" strokeWidth={1.75} />
      {:else if row.glyph.kind === "emoji"}
        <span class="text-[14px] leading-none">{row.glyph.emoji}</span>
      {:else}
        <span class="text-[11px] font-semibold leading-none">{row.glyph.text}</span>
      {/if}
    </span>
  {/snippet}

  {#snippet label(row, rowId)}
    <label
      for={rowId}
      class="block select-none truncate text-[13px] font-medium leading-tight {row.inherited
        ? 'cursor-default'
        : 'cursor-pointer'}"
    >
      {row.team.name}
    </label>
  {/snippet}

  {#snippet meta(row, rowId)}
    <label
      for={rowId}
      class="max-w-full shrink-0 select-none truncate uppercase tracking-wide {row.inherited
        ? 'cursor-default'
        : 'cursor-pointer'}"
    >
      {row.team.key}
    </label>
  {/snippet}
</ConnectorLinkList>

<style>
  .team-tile {
    background: color-mix(in srgb, var(--team-color) 16%, transparent);
    color: color-mix(in srgb, var(--team-color) 75%, hsl(var(--foreground)));
  }
</style>
