<script lang="ts">
  import type { DiscordJoinView } from "./types";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { Option } from "effect";
  import { resolve } from "$app/paths";
  import AuthCheckLoading from "$lib/components/authGuard/AuthCheckLoading.svelte";
  import BrandHeader from "$lib/components/BrandHeader.svelte";
  import JoinDeadEnd from "./JoinDeadEnd.svelte";
  import JoinMatch from "./JoinMatch.svelte";
  import JoinSignIn from "./JoinSignIn.svelte";
  import { matchCopy, signInCopy } from "./joinCopy";

  interface Props {
    view: DiscordJoinView;
    signingOut: boolean;
    onContinue: () => void;
    onJoin: () => void;
    onEnterWorkspace: (organizationId: string) => void;
    onClaimThenEnter: (organizationId: string) => void;
    onRetry: () => void;
    onUseDifferentAccount: () => void;
  }

  const {
    view,
    signingOut,
    onContinue,
    onJoin,
    onEnterWorkspace,
    onClaimThenEnter,
    onRetry,
    onUseDifferentAccount,
  }: Props = $props();

  const leaving = $derived(
    signingOut ||
      ((view.kind === "match" || view.kind === "memberMatch") && view.claiming) ||
      (view.kind === "memberNothingWaiting" && view.opening) ||
      (view.kind === "signIn" && view.starting) ||
      (view.kind === "memberNoDiscord" && view.linking),
  );
</script>

{#snippet goHome()}
  <a
    href={resolve("/")}
    class="mx-auto w-fit rounded-md px-1 text-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    {m.chat_import_join_go_to_reintersect()}
  </a>
{/snippet}

{#snippet goToWorkspace(workspace: string, organizationId: string)}
  <button
    type="button"
    class="mx-auto w-fit rounded-md px-1 text-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
    disabled={leaving}
    onclick={() => onEnterWorkspace(organizationId)}
  >
    {m.chat_import_join_go_to_workspace({ workspace })}
  </button>
{/snippet}

{#snippet differentAccount()}
  <button
    type="button"
    class="mx-auto flex w-fit items-center gap-2 rounded-md px-1 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
    disabled={leaving}
    onclick={onUseDifferentAccount}
  >
    <ArrowLeft class="size-4" aria-hidden="true" />
    {signingOut ? m.common_status_signing_out() : m.chat_import_join_use_different_account()}
  </button>
{/snippet}

{#if view.kind === "loading" || view.kind === "entering"}
  <AuthCheckLoading />
{:else}
  <div class="flex flex-col gap-8">
    <BrandHeader title={null} />

    {#if view.kind === "signIn" || view.kind === "memberNoDiscord"}
      <JoinSignIn
        invite={view.invite}
        copy={signInCopy(view)}
        problem={view.problem}
        remedy={view.remedy}
        starting={view.kind === "signIn" ? view.starting : view.linking}
        {signingOut}
        {onContinue}
        {onUseDifferentAccount}
      >
        {#if view.kind === "memberNoDiscord"}
          {@render goToWorkspace(view.invite.workspace.name, view.organizationId)}
        {:else if view.signedIn && view.remedy !== "differentAccount"}
          {@render differentAccount()}
        {/if}
      </JoinSignIn>
    {:else if view.kind === "match" || view.kind === "memberMatch"}
      {@const copy = matchCopy(view)}
      <JoinMatch
        invite={view.invite}
        person={view.match.person}
        headline={copy.headline}
        circles={copy.circles}
        action={copy.action}
        busy={view.claiming}
        failureLine={copy.failure}
        onAction={onJoin}
      >
        {#if view.kind === "memberMatch"}
          {@render goToWorkspace(view.invite.workspace.name, view.organizationId)}
        {:else if Option.isNone(copy.action)}
          {@render goHome()}
        {:else}
          {@render differentAccount()}
        {/if}
      </JoinMatch>
    {:else if view.kind === "memberNothingWaiting"}
      <JoinMatch
        invite={view.invite}
        person={view.match.person}
        headline={m.chat_import_join_member_heading({ workspace: view.invite.workspace.name })}
        description={m.chat_import_join_member_nothing_waiting()}
        circles={[]}
        action={Option.some({
          label: m.chat_import_join_go_to_workspace({ workspace: view.invite.workspace.name }),
          busyLabel: m.chat_import_join_opening_workspace({ workspace: view.invite.workspace.name }),
        })}
        busy={view.opening}
        failureLine={Option.none()}
        onAction={() => onClaimThenEnter(view.organizationId)}
      />
    {:else if view.kind === "notOnList"}
      <JoinDeadEnd
        invite={view.invite}
        heading={m.chat_import_join_not_on_list_heading({ admin: view.adminName })}
        description={m.chat_import_join_not_on_list_description({ admin: view.adminName })}
      >
        {@render differentAccount()}
      </JoinDeadEnd>
    {:else if view.kind === "linkOff"}
      <JoinDeadEnd
        invite={view.invite}
        heading={m.chat_import_join_link_off_heading()}
        description={m.chat_import_join_link_off_description({ admin: view.invite.admin.name })}
      >
        {@render goHome()}
      </JoinDeadEnd>
    {:else if view.kind === "notFound"}
      <JoinDeadEnd
        heading={m.chat_import_join_not_found_heading()}
        description={m.chat_import_join_not_found_description()}
      >
        {@render goHome()}
      </JoinDeadEnd>
    {:else}
      <JoinDeadEnd
        heading={m.chat_import_join_load_failed_heading()}
        description={m.common_feedback_check_connection_then_try_again()}
      >
        <Button variant="outline" class="w-full" onclick={onRetry}>
          {m.common_actions_try_again()}
        </Button>
      </JoinDeadEnd>
    {/if}
  </div>
{/if}
