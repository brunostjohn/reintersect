<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import SquareTerminal from "@lucide/svelte/icons/square-terminal";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Input, Label } from "@reintersect/ui";
  import { Option } from "effect";
  import CliHeader from "./CliHeader.svelte";
  import { cliUserCodeOf } from "./cliCode";

  interface Props {
    oncode: (code: string) => void;
  }

  const { oncode }: Props = $props();

  const inputId = $props.id();
  const errorId = `${inputId}-error`;

  let input = $state<HTMLInputElement | null>(null);
  let value = $state("");
  let invalid = $state(false);

  const focusInput: Attachment<HTMLInputElement> = (node) => {
    node.focus({ preventScroll: true });
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();

    Option.match(cliUserCodeOf(value), {
      onNone: () => {
        invalid = true;
        input?.focus();
      },
      onSome: oncode,
    });
  };
</script>

<form class="flex flex-col gap-8" novalidate onsubmit={submit}>
  <CliHeader
    icon={SquareTerminal}
    title={m.apps_cli_title()}
    body={m.apps_cli_entry_body()}
    takesFocus={false}
  />
  <div class="flex flex-col gap-2">
    <Label for={inputId}>{m.apps_cli_entry_label()}</Label>
    <Input
      id={inputId}
      bind:ref={input}
      bind:value
      autocomplete="off"
      autocapitalize="characters"
      spellcheck="false"
      placeholder={m.apps_cli_entry_placeholder()}
      class={cn(
        "h-12 font-mono text-lg uppercase tracking-[0.18em] placeholder:tracking-[0.18em] md:text-lg",
        invalid && "border-destructive",
      )}
      aria-invalid={invalid ? true : undefined}
      aria-describedby={invalid ? errorId : undefined}
      oninput={() => {
        invalid = false;
      }}
      {@attach focusInput}
    />
    {#if invalid}
      <p id={errorId} class="text-[13px] text-destructive" role="alert">
        {m.apps_cli_entry_invalid()}
      </p>
    {/if}
  </div>
  <div class="flex sm:justify-end">
    <Button type="submit" class="w-full bg-brand-600 text-white hover:bg-brand-700 sm:w-auto">
      {m.common_actions_continue()}
    </Button>
  </div>
</form>
