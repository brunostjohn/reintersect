<script lang="ts">
  import type { ReintersectViewer } from "./types";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, buttonVariants, Input, Label, Skeleton } from "@reintersect/ui";

  interface Props {
    viewer: ReintersectViewer | null | undefined;
    defaultCircleName: string;
    signInHref: string;
    accepting?: boolean;
    accepted?: boolean;
    error?: string | undefined;
    backHref: string;
    onaccept: (circleName: string) => void;
  }

  const {
    viewer,
    defaultCircleName,
    signInHref,
    accepting = false,
    accepted = false,
    error,
    backHref,
    onaccept,
  }: Props = $props();

  const fieldId = $props.id();

  let circleName = $state<string | undefined>(undefined);

  const name = $derived(circleName ?? defaultCircleName);
  const busy = $derived(accepting || accepted);
</script>

<section
  class="flex flex-col gap-4 rounded-xl border px-4 py-5 sm:px-5"
  data-testid="connect-join-reintersect"
>
  {#if viewer === undefined}
    <div
      class="flex flex-col gap-3"
      role="status"
      aria-busy="true"
      aria-label={m.connect_join_reintersect_checking()}
    >
      <Skeleton class="h-4 w-48" />
      <Skeleton class="h-10 w-full rounded-md" />
      <Skeleton class="h-10 w-28 rounded-md" />
    </div>
  {:else if viewer === null}
    <div class="flex flex-col gap-1">
      <h2 class="text-sm font-medium">{m.connect_join_reintersect_signed_out_title()}</h2>
      <p class="text-[13px] text-muted-foreground">
        {m.connect_join_reintersect_signed_out_body()}
      </p>
    </div>
    <div class="flex flex-col gap-3 sm:flex-row">
      <a href={signInHref} class={buttonVariants()} data-testid="connect-join-sign-in">
        {m.connect_join_reintersect_sign_in()}
      </a>
      <Button variant="ghost" href={backHref} data-testid="connect-join-back">
        <ArrowLeft aria-hidden="true" />
        {m.common_actions_back()}
      </Button>
    </div>
  {:else}
    <form
      class="flex flex-col gap-4"
      onsubmit={(event) => {
        event.preventDefault();
        onaccept(name.trim());
      }}
    >
      <h2 class="text-sm font-medium">
        {m.connect_join_reintersect_connect_to({ workspace: viewer.workspaceName })}
      </h2>
      <div class="flex flex-col gap-2">
        <Label for={fieldId}>{m.connect_join_reintersect_circle_name()}</Label>
        <Input
          id={fieldId}
          value={name}
          oninput={(event) => (circleName = event.currentTarget.value)}
          maxlength={80}
          required
          disabled={busy}
          aria-describedby="{fieldId}-hint"
        />
        <p id="{fieldId}-hint" class="text-xs text-muted-foreground">
          {m.connect_join_reintersect_circle_name_hint()}
        </p>
      </div>

      {#if accepted}
        <p role="status" class="text-[13px]">{m.connect_join_reintersect_success()}</p>
      {:else if error}
        <p role="alert" class="text-[13px] text-destructive">{error}</p>
      {/if}

      <div class="flex flex-col gap-3 sm:flex-row">
        <Button
          type="submit"
          class="max-sm:w-full"
          disabled={busy || name.trim().length === 0}
          data-testid="connect-join-reintersect-connect"
        >
          {#if busy}
            <LoaderCircle class="animate-spin" aria-hidden="true" />
            {m.connect_join_reintersect_connecting()}
          {:else}
            {m.connect_join_reintersect_connect()}
          {/if}
        </Button>
        <Button
          variant="ghost"
          href={backHref}
          class={busy ? "pointer-events-none opacity-50" : undefined}
          aria-disabled={busy}
          tabindex={busy ? -1 : undefined}
          data-testid="connect-join-back"
        >
          <ArrowLeft aria-hidden="true" />
          {m.common_actions_back()}
        </Button>
      </div>
    </form>
  {/if}
</section>
