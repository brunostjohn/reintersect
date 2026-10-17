<script lang="ts">
  import type { AppSourceGithubUnavailable } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, Checkbox, Dialog, InputGroup, Label, Skeleton } from "@reintersect/ui";
  import { createMutation, createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { Effect, Option } from "effect";
  import { toast } from "svelte-sonner";
  import GithubIcon from "$lib/components/ui/settings/parts/organisation/integrations/GithubIcon.svelte";
  import { AppsRPCClient, eq } from "$lib/effect";
  import { useOrgPermissions } from "$lib/hooks";
  import AppSourceGithubFix from "./AppSourceGithubFix.svelte";
  import { appsFailureLine, appsFailureTag } from "./appFailures";
  import { isValidSourceRepositoryName } from "./appInputs";
  import { githubFixAvailable, githubReasonLine } from "./appSourceLabels";
  import { appSourceGithubTargetQueryKey, appSourceGithubTargetQueryOptions } from "./appsQueries";

  interface Props {
    appId: string;
    branch: string;
    onMoved: () => void;
    onClose: () => void;
  }

  const { appId, branch, onMoved, onClose }: Props = $props();

  const id = $props.id();

  let edited = $state<string | null>(null);
  let wireDeploys = $state(true);
  let invalid = $state<string | null>(null);
  let takenName = $state<string | null>(null);
  let fixing = $state(false);

  const queryClient = useQueryClient();
  const permissions = useOrgPermissions();
  const target = createQuery(() => ({
    ...appSourceGithubTargetQueryOptions(appId),
    refetchOnWindowFocus: fixing ? ("always" as const) : false,
  }));

  const ready = $derived(target.data?.status === "ready" ? target.data : null);
  const unavailable = $derived<AppSourceGithubUnavailable | null>(
    target.data?.status === "unavailable" ? target.data : null,
  );
  const blocked = $derived(
    unavailable !== null &&
      !(unavailable.reason === "not-connected" && permissions.role === undefined)
      ? unavailable
      : null,
  );
  const repositoryName = $derived(edited ?? ready?.suggestedName ?? "");
  const canConnect = $derived(permissions.hasRole(["admin", "owner"]));

  const move = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (requested: string) {
        const client = yield* AppsRPCClient;

        return yield* client.MoveAppSourceToGithub({
          appId,
          repositoryName: requested,
          wireDeploys,
        });
      }),
      onSuccess: () => {
        onMoved();
        onClose();
      },
      onError: (error: unknown, requested: string) => {
        const tag = appsFailureTag(error);

        if (Option.contains(tag, "HostedRepositoryNameTakenError")) {
          takenName = requested;
          return;
        }
        if (Option.contains(tag, "HostedRepositoryGithubUnavailableError")) {
          void queryClient.invalidateQueries({ queryKey: appSourceGithubTargetQueryKey(appId) });
        }

        toast.error(appsFailureLine(error, m.apps_source_move_failed()));
      },
    }),
  );

  const problem = $derived.by(() => {
    if (invalid !== null) return invalid;
    if (takenName !== null && takenName === repositoryName.trim() && ready !== null) {
      return m.apps_source_move_name_taken({ account: ready.accountLogin });
    }

    return null;
  });

  const nameProblem = (name: string) => {
    if (name === "") return m.apps_source_move_name_required();
    if (!isValidSourceRepositoryName(name)) return m.apps_source_move_name_invalid();

    return null;
  };

  const handleOpenChange = (open: boolean) => {
    if (!(open || move.isPending)) onClose();
  };

  const rename = (value: string) => {
    edited = value;
    invalid = null;
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();

    const requested = repositoryName.trim();

    invalid = nameProblem(requested);

    if (invalid !== null) return;

    move.mutate(requested);
  };
</script>

{#snippet notice(title: string, description: string | null, fix: AppSourceGithubUnavailable)}
  <div class="rounded-lg border border-border/70 bg-muted/30 p-4">
    <p class="flex items-center gap-2 text-sm font-medium">
      <GithubIcon class="size-4 shrink-0" />
      {title}
    </p>
    {#if description !== null}
      <p class="mt-1 text-pretty text-[13px] text-muted-foreground">{description}</p>
    {/if}
    {#if githubFixAvailable({ target: fix, canConnect })}
      <div class="mt-3 flex flex-wrap items-center gap-2">
        <AppSourceGithubFix
          target={fix}
          {canConnect}
          look="button"
          retrying={target.isFetching}
          onRetry={() => void target.refetch()}
          onFixStarted={() => (fixing = true)}
        />
      </div>
    {/if}
  </div>
{/snippet}

{#snippet closeFooter()}
  <Dialog.Footer>
    <Button type="button" variant="outline" onclick={onClose}>{m.common_actions_close()}</Button>
  </Dialog.Footer>
{/snippet}

<Dialog.Root open onOpenChange={handleOpenChange}>
  <Dialog.Content
    class="max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto overscroll-contain"
    hideClose={move.isPending}
    escapeKeydownBehavior={move.isPending ? "ignore" : "close"}
    interactOutsideBehavior={move.isPending ? "ignore" : "close"}
  >
    <Dialog.Header>
      <Dialog.Title>{m.apps_source_move_dialog_title()}</Dialog.Title>
      <Dialog.Description>{m.apps_source_move_dialog_description()}</Dialog.Description>
    </Dialog.Header>

    {#if ready !== null}
      <form class="space-y-5" autocomplete="off" novalidate onsubmit={submit}>
        <div class="space-y-2">
          <Label for="{id}-name">{m.apps_source_move_name_label()}</Label>
          <InputGroup.Root
            class="h-10 bg-background shadow-none ring-offset-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 dark:bg-background has-[[data-slot=input-group-control]:focus-visible]:border-input has-[[data-slot=input-group-control]:focus-visible]:ring-2 has-[[data-slot=input-group-control]:focus-visible]:ring-ring"
          >
            <InputGroup.Addon class="gap-1.5 pr-0 font-normal">
              <GithubIcon class="size-4 shrink-0" />
              <span class="font-mono text-[13px]">{ready.accountLogin}/</span>
            </InputGroup.Addon>
            <InputGroup.Input
              id="{id}-name"
              class="h-full font-mono focus-visible:ring-offset-0 md:text-[13px]"
              autocapitalize="none"
              spellcheck={false}
              aria-invalid={problem !== null}
              aria-describedby="{id}-name-note"
              disabled={move.isPending}
              bind:value={() => repositoryName, rename}
            />
          </InputGroup.Root>
          <p
            id="{id}-name-note"
            class={[
              "min-h-5 text-pretty text-[13px] leading-5",
              problem === null ? "text-muted-foreground" : "text-destructive",
            ]}
            role={problem === null ? undefined : "alert"}
          >
            {problem ?? m.apps_source_move_name_hint()}
          </p>
        </div>

        <div class="space-y-1">
          <div class="flex items-center gap-2.5">
            <Checkbox id="{id}-deploys" bind:checked={wireDeploys} disabled={move.isPending} />
            <Label for="{id}-deploys" class="cursor-pointer">
              {m.apps_source_move_deploy_label()}
            </Label>
          </div>
          <p class="pl-7 text-pretty text-[13px] text-muted-foreground">
            {m.apps_source_move_deploy_description({ branch })}
          </p>
        </div>

        <Dialog.Footer>
          <Button
            type="button"
            variant="outline"
            disabled={move.isPending}
            onclick={() => handleOpenChange(false)}
          >
            {m.common_actions_cancel()}
          </Button>
          <Button type="submit" disabled={move.isPending}>
            {#if move.isPending}
              <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
            {/if}
            {m.apps_source_move()}
          </Button>
        </Dialog.Footer>
      </form>
    {:else if blocked !== null}
      {@render notice(
        m.apps_source_move_unavailable_title(),
        githubReasonLine({ reason: blocked.reason, canConnect }),
        blocked,
      )}
      {@render closeFooter()}
    {:else if target.isError}
      {@render notice(m.apps_source_github_check_failed(), null, {
        status: "unavailable",
        reason: "unavailable",
        url: null,
      })}
      {@render closeFooter()}
    {:else}
      <div class="space-y-5" role="status" aria-label={m.apps_source_github_checking()}>
        <div class="space-y-2">
          <Skeleton class="h-4 w-28" />
          <Skeleton class="h-10 w-full" />
          <Skeleton class="h-3 w-40" />
        </div>
        <div class="space-y-1.5">
          <Skeleton class="h-4 w-36" />
          <Skeleton class="h-3 w-full" />
        </div>
        <Dialog.Footer>
          <Button type="button" variant="outline" onclick={onClose}>
            {m.common_actions_cancel()}
          </Button>
          <Button type="button" disabled>{m.apps_source_move()}</Button>
        </Dialog.Footer>
      </div>
    {/if}
  </Dialog.Content>
</Dialog.Root>
