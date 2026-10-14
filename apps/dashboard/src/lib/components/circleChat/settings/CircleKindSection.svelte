<script lang="ts">
  import type { TeamKind } from "@reintersect/effect/schema";
  import { m } from "@reintersect/copy/messages";
  import { TeamKindSchema } from "@reintersect/effect/schema";
  import { RadioGroup } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { Schema } from "effect";
  import { useZeroMutation } from "$lib/components/zero";
  import CircleKindConfirmDialog from "./CircleKindConfirmDialog.svelte";

  interface Props {
    teamId: string;
    circleName: string;
    kind: TeamKind;
    lockedKind?: TeamKind;
    class?: string;
  }

  const { teamId, circleName, kind, lockedKind, class: className }: Props = $props();

  const setKind = useZeroMutation(() => ({
    mutator: mutators.team.setKind,
    errorMessage: m.circle_chat_settings_kind_failed(),
  }));

  let confirmOpen = $state(false);
  let target = $state<TeamKind>("posts");

  const blocked = (option: TeamKind) => lockedKind !== undefined && option !== lockedKind;

  const choose = (value: string) => {
    if (!Schema.is(TeamKindSchema)(value) || value === kind || blocked(value)) return;

    target = value;
    confirmOpen = true;
  };
</script>

<section class={className} aria-labelledby="circle-kind-heading">
  <h2 id="circle-kind-heading" class="mb-2 text-sm font-medium text-muted-foreground">
    {m.circle_chat_settings_kind_heading()}
  </h2>
  <RadioGroup.Root
    bind:value={() => kind, choose}
    aria-labelledby="circle-kind-heading"
    class="gap-0 overflow-hidden rounded-xl border border-muted-foreground/20"
  >
    {#each TeamKindSchema.literals as option, index (option)}
      {#if index > 0}
        <div class="border-t border-border/70"></div>
      {/if}
      <label
        for={`circle-kind-${option}`}
        class={[
          "flex items-center gap-4 px-4 py-4 transition-colors sm:px-5",
          blocked(option)
            ? "cursor-not-allowed"
            : "cursor-pointer active:bg-muted [@media(hover:hover)]:hover:bg-accent/40",
        ]}
      >
        <span class="min-w-0 flex-1 select-none">
          <span class={["block text-sm font-medium", blocked(option) && "text-muted-foreground"]}>
            {m.circle_chat_settings_kind_title({ kind: option })}
          </span>
          <span
            id={`circle-kind-${option}-description`}
            class="mt-px block text-[13px] text-muted-foreground"
          >
            {lockedKind !== undefined && blocked(option)
              ? m.circle_chat_settings_kind_locked({ kind: lockedKind })
              : m.circle_chat_settings_kind_description({ kind: option })}
          </span>
        </span>
        <RadioGroup.Item
          id={`circle-kind-${option}`}
          value={option}
          disabled={blocked(option)}
          aria-describedby={`circle-kind-${option}-description`}
          class="shrink-0"
        />
      </label>
    {/each}
  </RadioGroup.Root>
</section>

<CircleKindConfirmDialog
  bind:open={confirmOpen}
  kind={target}
  {circleName}
  onconfirm={(next) => void setKind.mutate({ teamId, kind: next })}
/>
