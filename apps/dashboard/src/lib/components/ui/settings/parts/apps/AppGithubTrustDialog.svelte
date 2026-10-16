<script lang="ts">
  import type { AppGithubRepositoryOption } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button, Dialog, Label } from "@reintersect/ui";
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  import { Array, Effect, Option } from "effect";
  import { AppsRPCClient, eq } from "$lib/effect";
  import AppGithubTrustDialogRepository from "./AppGithubTrustDialogRepository.svelte";
  import AppGithubTrustDialogScopeField from "./AppGithubTrustDialogScopeField.svelte";
  import { appsFailureLine, appsFailureTag } from "./appFailures";
  import { appGithubTrustScopesQueryOptions } from "./appGithubTrustDialogQueries";
  import { githubRefOf, isValidGithubRepository } from "./appInputs";

  interface Props {
    appId: string;
    onClose: () => void;
  }

  const { appId, onClose }: Props = $props();

  let manual = $state(false);
  let picked = $state.raw<AppGithubRepositoryOption | null>(null);
  let typed = $state("");
  let branch = $state<string | null>(null);
  let environment = $state<string | null>(null);
  let invalid = $state<string | null>(null);
  let submittedRepository = $state<string | null>(null);

  const repository = $derived(manual ? typed.trim() : (picked?.fullName ?? ""));
  const scopes = createQuery(() =>
    appGithubTrustScopesQueryOptions(appId, manual ? null : (picked?.fullName ?? null)),
  );
  const defaultBranch = $derived(manual ? null : (picked?.defaultBranch ?? null));
  const branchOptions = $derived(
    Array.dedupe(Array.appendAll(Array.fromNullable(defaultBranch), scopes.data?.branches ?? [])),
  );
  const environmentOptions = $derived(scopes.data?.environments ?? []);
  const branchNote = $derived.by(() => {
    if (scopes.isError) return m.apps_github_branch_failed();

    return branchOptions.length === 0 ? m.apps_github_branch_hint() : null;
  });
  const environmentNote = $derived(
    environmentOptions.length === 0 ? m.apps_github_environment_hint() : null,
  );

  const add = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (confirmPublic: boolean) {
        const client = yield* AppsRPCClient;

        return yield* client.AddAppGithubTrust({
          appId,
          repository,
          ...(branch === null ? {} : { ref: githubRefOf(branch) }),
          ...(environment === null ? {} : { environment }),
          ...(confirmPublic ? { confirmPublic } : {}),
        });
      }),
      onSuccess: () => onClose(),
    }),
  );

  const unverified = $derived(
    add.isError && Option.contains(appsFailureTag(add.error), "AppGithubRepositoryUnverifiedError"),
  );
  const confirming = $derived(unverified && submittedRepository === repository);
  const scopeLocked = $derived(add.isPending || repository === "");
  const failure = $derived(
    add.isError && !unverified ? appsFailureLine(add.error, m.apps_github_add_failed()) : null,
  );

  const pick = (option: AppGithubRepositoryOption) => {
    picked = option;
    branch = option.defaultBranch;
    invalid = null;
  };

  const enterManually = (prefill: string) => {
    manual = true;
    typed = prefill;
    branch = null;
    invalid = null;
  };

  const chooseFromGithub = () => {
    manual = false;
    branch = picked?.defaultBranch ?? null;
    invalid = null;
  };

  const repositoryProblem = () => {
    if (repository === "") return m.apps_github_repository_required();
    if (!isValidGithubRepository(repository)) return m.apps_github_repository_invalid();

    return null;
  };

  const handleOpenChange = (open: boolean) => {
    if (!(open || add.isPending)) onClose();
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    invalid = repositoryProblem();

    if (invalid !== null) return;

    const confirmPublic = confirming;

    submittedRepository = repository;
    add.mutate(confirmPublic);
  };
</script>

<Dialog.Root open onOpenChange={handleOpenChange}>
  <Dialog.Content
    class="max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto overscroll-contain"
    hideClose={add.isPending}
    escapeKeydownBehavior={add.isPending ? "ignore" : "close"}
    interactOutsideBehavior={add.isPending ? "ignore" : "close"}
  >
    <Dialog.Header>
      <Dialog.Title>{m.apps_github_add_title()}</Dialog.Title>
      <Dialog.Description>{m.apps_github_add_description()}</Dialog.Description>
    </Dialog.Header>

    <form class="space-y-5" autocomplete="off" onsubmit={submit} novalidate>
      <div class="space-y-2">
        <Label id="app-github-repository-label" for="app-github-repository">
          {m.apps_github_repository_label()}
        </Label>
        <AppGithubTrustDialogRepository
          id="app-github-repository"
          labelId="app-github-repository-label"
          {appId}
          {picked}
          {manual}
          bind:typed
          disabled={add.isPending}
          onPick={pick}
          onManual={enterManually}
          onChooseFromGithub={chooseFromGithub}
        />
        {#if invalid !== null}
          <p class="text-sm text-destructive" role="alert">{invalid}</p>
        {/if}
      </div>
      <div class="space-y-2">
        <Label id="app-github-branch-label" for="app-github-branch">
          {m.apps_github_branch_label()}
        </Label>
        <AppGithubTrustDialogScopeField
          id="app-github-branch"
          labelId="app-github-branch-label"
          selected={branch}
          options={branchOptions}
          defaultOption={defaultBranch}
          anyLabel={m.apps_github_scope_any()}
          searchPlaceholder={m.apps_github_branch_search()}
          useLabel={(value) => m.apps_github_branch_use({ branch: value })}
          loadingLabel={m.apps_github_branch_loading()}
          loading={scopes.isLoading}
          note={branchNote}
          disabled={scopeLocked}
          onChange={(value) => (branch = value)}
        />
      </div>
      <div class="space-y-2">
        <Label id="app-github-environment-label" for="app-github-environment">
          {m.apps_github_environment_label()}
        </Label>
        <AppGithubTrustDialogScopeField
          id="app-github-environment"
          labelId="app-github-environment-label"
          selected={environment}
          options={environmentOptions}
          anyLabel={m.apps_github_environment_any()}
          searchPlaceholder={m.apps_github_environment_search()}
          useLabel={(value) => m.apps_github_environment_use({ environment: value })}
          loadingLabel={m.apps_github_environment_loading()}
          loading={scopes.isLoading}
          note={environmentNote}
          disabled={scopeLocked}
          onChange={(value) => (environment = value)}
        />
        <p class="text-pretty text-xs text-muted-foreground">{m.apps_github_scope_hint()}</p>
      </div>

      {#if failure !== null}
        <p class="text-sm text-destructive" role="alert">{failure}</p>
      {:else if confirming}
        <p class="flex gap-2 text-pretty text-sm text-warning" role="alert">
          <span class="flex h-5 shrink-0 items-center">
            <TriangleAlert class="size-4" aria-hidden="true" />
          </span>
          {m.apps_github_unverified_warning({ repository })}
        </p>
      {/if}

      <Dialog.Footer>
        <Button
          type="button"
          variant="outline"
          disabled={add.isPending}
          onclick={() => handleOpenChange(false)}
        >
          {m.common_actions_cancel()}
        </Button>
        <Button type="submit" disabled={add.isPending}>
          {#if add.isPending}
            <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
          {/if}
          {confirming ? m.apps_github_add_anyway() : m.apps_github_add_submit()}
        </Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
