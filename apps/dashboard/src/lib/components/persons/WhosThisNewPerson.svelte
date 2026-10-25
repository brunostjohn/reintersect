<script module lang="ts">
  import type { NewPerson } from "@reintersect/effect/schema";
  import {
    PersonDomainSchema,
    PersonEmailSchema,
    PersonNameSchema,
  } from "@reintersect/effect/schema";
  import { Option, Schema } from "effect";

  const WEBSITE_PREFIX = /^https?:\/\/(www\.)?/iu;

  const TRAILING_PATH = /\/.*$/u;

  const decodeName = Schema.decodeUnknownOption(PersonNameSchema);

  const decodeEmail = Schema.decodeUnknownOption(PersonEmailSchema);

  const decodeDomain = Schema.decodeUnknownOption(PersonDomainSchema);

  const websiteDomain = (value: string) =>
    value.trim().replace(WEBSITE_PREFIX, "").replace(TRAILING_PATH, "");
</script>

<script lang="ts">
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import { m } from "@reintersect/copy/messages";
  import { Button, Input, Label } from "@reintersect/ui";
  import { untrack } from "svelte";

  interface Props {
    initialName?: string;
    pending?: boolean;
    problem?: string | null;
    onsave: (person: NewPerson) => void;
    onback: () => void;
  }

  const { initialName = "", pending = false, problem = null, onsave, onback }: Props = $props();

  const ids = $props.id();

  let name = $state(untrack(() => initialName));
  let email = $state("");
  let website = $state("");
  let attempted = $state(false);

  const parsedName = $derived(decodeName(name));
  const parsedEmail = $derived(
    email.trim().length === 0 ? Option.some(undefined) : decodeEmail(email),
  );
  const parsedDomain = $derived(
    website.trim().length === 0 ? Option.some(undefined) : decodeDomain(websiteDomain(website)),
  );
  const nameError = $derived(attempted && Option.isNone(parsedName));
  const emailError = $derived(attempted && Option.isNone(parsedEmail));
  const domainError = $derived(attempted && Option.isNone(parsedDomain));

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    attempted = true;

    const person = Option.all({ name: parsedName, email: parsedEmail, domain: parsedDomain });
    if (Option.isNone(person) || pending) return;

    onsave(person.value);
  };
</script>

<form class="flex flex-col gap-3 p-3" onsubmit={submit} novalidate>
  <div class="flex items-center gap-1.5">
    <button
      type="button"
      class="-ml-1 grid size-7 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      aria-label={m.common_actions_back()}
      onclick={onback}
    >
      <ArrowLeft class="size-3.5" />
    </button>
    <p class="text-[13px] font-medium">{m.voice_memos_new_person_title()}</p>
  </div>

  <div class="flex flex-col gap-1.5">
    <Label for="{ids}-name" class="text-xs">{m.voice_memos_name_label()}</Label>
    <Input
      id="{ids}-name"
      bind:value={name}
      autofocus
      autocomplete="off"
      aria-invalid={nameError}
      aria-describedby={nameError ? `${ids}-name-error` : undefined}
      class="h-9 md:text-[13px]"
    />
    {#if nameError}
      <p id="{ids}-name-error" class="text-xs text-destructive">{m.voice_memos_name_required()}</p>
    {/if}
  </div>

  <div class="flex flex-col gap-1.5">
    <Label for="{ids}-email" class="text-xs">
      {m.voice_memos_email_label()}
      <span class="font-normal text-muted-foreground">{m.voice_memos_optional()}</span>
    </Label>
    <Input
      id="{ids}-email"
      type="email"
      bind:value={email}
      autocomplete="off"
      placeholder={m.voice_memos_email_placeholder()}
      aria-invalid={emailError}
      aria-describedby={emailError ? `${ids}-email-error` : undefined}
      class="h-9 md:text-[13px]"
    />
    {#if emailError}
      <p id="{ids}-email-error" class="text-xs text-destructive">{m.voice_memos_email_invalid()}</p>
    {/if}
  </div>

  <div class="flex flex-col gap-1.5">
    <Label for="{ids}-company" class="text-xs">
      {m.voice_memos_company_label()}
      <span class="font-normal text-muted-foreground">{m.voice_memos_optional()}</span>
    </Label>
    <Input
      id="{ids}-company"
      bind:value={website}
      autocomplete="off"
      placeholder={m.voice_memos_company_placeholder()}
      aria-invalid={domainError}
      aria-describedby={domainError ? `${ids}-company-error` : undefined}
      class="h-9 md:text-[13px]"
    />
    {#if domainError}
      <p id="{ids}-company-error" class="text-xs text-destructive">
        {m.voice_memos_company_invalid()}
      </p>
    {/if}
  </div>

  {#if problem}
    <p class="text-xs text-destructive" role="alert">{problem}</p>
  {/if}

  <Button type="submit" size="sm" class="h-8" disabled={pending} aria-busy={pending}>
    {m.common_actions_save()}
  </Button>
</form>
