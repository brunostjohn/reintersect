<script lang="ts">
  import type { Snippet } from "svelte";
  import type { DiscordJoinInfo, DiscordJoinRemedy, DiscordJoinSignInProblem } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { Option } from "effect";
  import { resolve } from "$app/paths";
  import DiscordGlyph from "$lib/components/chatImport/brand/DiscordGlyph.svelte";
  import JoinMarks from "./JoinMarks.svelte";
  import JoinProblem from "./JoinProblem.svelte";

  interface JoinSignInCopy {
    readonly heading: string;
    readonly description: string;
    readonly discordLabel: string;
  }

  interface Props {
    invite: DiscordJoinInfo;
    copy: JoinSignInCopy;
    problem: Option.Option<DiscordJoinSignInProblem>;
    remedy: DiscordJoinRemedy;
    starting: boolean;
    signingOut: boolean;
    onContinue: () => void;
    onUseDifferentAccount: () => void;
    children?: Snippet;
  }

  const {
    invite,
    copy,
    problem,
    remedy,
    starting,
    signingOut,
    onContinue,
    onUseDifferentAccount,
    children,
  }: Props = $props();

  const PRIMARY =
    "w-full bg-brand-700 text-white transition-colors hover:bg-brand-600 disabled:bg-brand-600/60 disabled:text-white/80 disabled:opacity-100";

  const currentProblem = $derived(Option.getOrNull(problem));
  const retriesDiscord = $derived(remedy === "emailCode" && currentProblem === "unverifiedEmail");
</script>

<div class="flex flex-col gap-6 text-center">
  <JoinMarks {invite} />

  <div class="flex flex-col gap-2">
    <h1 class="text-balance text-xl font-semibold tracking-tight">{copy.heading}</h1>
    <p class="text-pretty text-sm text-muted-foreground">{copy.description}</p>
  </div>

  {#if currentProblem}
    <JoinProblem problem={currentProblem} {invite} />
  {/if}

  <div class="flex flex-col gap-3">
    {#if remedy === "emailCode"}
      <Button href={resolve("/auth")} class={PRIMARY}>
        {m.chat_import_join_sign_in_with_email()}
      </Button>
      {#if retriesDiscord}
        <button
          type="button"
          class="mx-auto flex w-fit items-center gap-2 rounded-md px-1 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          disabled={starting}
          onclick={onContinue}
        >
          {starting ? m.chat_import_join_opening_discord() : copy.discordLabel}
        </button>
      {/if}
    {:else if remedy === "differentAccount"}
      <Button class={PRIMARY} disabled={signingOut} onclick={onUseDifferentAccount}>
        {#if signingOut}
          <LoaderCircle class="animate-spin" aria-hidden="true" />
          {m.common_status_signing_out()}
        {:else}
          {m.chat_import_join_use_different_account()}
        {/if}
      </Button>
    {:else}
      <Button class={PRIMARY} disabled={starting} onclick={onContinue}>
        {#if starting}
          <LoaderCircle class="animate-spin" aria-hidden="true" />
          {m.chat_import_join_opening_discord()}
        {:else}
          <DiscordGlyph aria-hidden="true" />
          {copy.discordLabel}
        {/if}
      </Button>
    {/if}

    {@render children?.()}
  </div>
</div>
