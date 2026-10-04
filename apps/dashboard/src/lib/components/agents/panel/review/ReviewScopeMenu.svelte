<script lang="ts">
  import type { CodingReviewCommit, CodingReviewScope } from "@reintersect/effect/codingReview";
  import type { ReviewSelection } from "./types.ts";
  import CheckIcon from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import GitCommitHorizontal from "@lucide/svelte/icons/git-commit-horizontal";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";
  import { scopeLabel } from "./reviewScopes";

  interface Props {
    selection: ReviewSelection;
    commits: ReadonlyArray<CodingReviewCommit>;
    onSelect: (selection: ReviewSelection) => void;
  }

  const { selection, commits, onSelect }: Props = $props();

  const WORKING_SCOPES: ReadonlyArray<CodingReviewScope> = ["uncommitted", "unstaged", "staged"];

  const selected = $derived(
    selection.scope === "commit" ? `commit:${selection.commit ?? ""}` : selection.scope,
  );
  const triggerLabel = $derived(
    selection.scope === "commit"
      ? (commits.find(({ sha }) => sha === selection.commit)?.shortSha ??
          selection.commit?.slice(0, 7) ??
          scopeLabel("commit"))
      : scopeLabel(selection.scope),
  );

  const choose = (scope: CodingReviewScope, commit?: string) =>
    onSelect({ scope, commit, repositoryId: selection.repositoryId });
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          class="h-8 shrink-0 gap-1 rounded-full bg-muted/60 px-3 text-[13px] font-medium text-foreground hover:bg-muted"
          aria-label={m.agents_review_scope_menu({ scope: triggerLabel })}
        >
          <span class="max-w-[10rem] truncate">{triggerLabel}</span>
          <ChevronDown class="size-3.5 text-muted-foreground" />
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.agents_review_scope_menu_label()}
    dropdownAlign="start"
    dropdownSideOffset={6}
    dropdownClass="min-w-52"
  >
    <DropdownContextMenu.RadioGroup value={selected}>
      {#each WORKING_SCOPES as scope (scope)}
        {@render radio(scope, scopeLabel(scope), () => choose(scope))}
      {/each}
      <DropdownContextMenu.Separator />
      <DropdownContextMenu.Sub mobileTitle={scopeLabel("commit")}>
        <DropdownContextMenu.SubTrigger class="gap-2">
          <span class="min-w-0 flex-1 truncate">{scopeLabel("commit")}</span>
          {#if selection.scope === "commit"}
            <span aria-hidden="true" class="size-1.5 shrink-0 rounded-full bg-primary/50"></span>
          {/if}
        </DropdownContextMenu.SubTrigger>
        <DropdownContextMenu.SubContent dropdownClass="max-h-80 w-72 overflow-y-auto">
          {#if commits.length === 0}
            <DropdownContextMenu.Item disabled
              >{m.agents_review_no_commits()}</DropdownContextMenu.Item
            >
          {/if}
          {#each commits as commit (commit.sha)}
            <DropdownContextMenu.RadioItem
              value="commit:{commit.sha}"
              aria-label={commit.subject}
              class="gap-2"
              onSelect={() => choose("commit", commit.sha)}
            >
              {#snippet children({ checked })}
                <GitCommitHorizontal class="size-4 shrink-0 text-muted-foreground" />
                <span class="min-w-0 flex-1 truncate">{commit.subject}</span>
                <span class="shrink-0 font-mono text-xs text-muted-foreground"
                  >{commit.shortSha}</span
                >
                <CheckIcon class={cn("size-4 shrink-0", !checked && "text-transparent")} />
              {/snippet}
            </DropdownContextMenu.RadioItem>
          {/each}
        </DropdownContextMenu.SubContent>
      </DropdownContextMenu.Sub>
      {@render radio("branch", scopeLabel("branch"), () => choose("branch"))}
    </DropdownContextMenu.RadioGroup>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>

{#snippet radio(value: string, label: string, onPick: () => void)}
  <DropdownContextMenu.RadioItem {value} aria-label={label} class="gap-2" onSelect={onPick}>
    {#snippet children({ checked })}
      <span class="min-w-0 flex-1 truncate">{label}</span>
      <CheckIcon class={cn("size-4 shrink-0", !checked && "text-transparent")} />
    {/snippet}
  </DropdownContextMenu.RadioItem>
{/snippet}
