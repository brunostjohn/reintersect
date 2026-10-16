<script lang="ts">
  import type {
    PropsField,
    PropsValues,
    UnsupportedField,
  } from "$lib/components/editor/adapters/integrationPropsForm";
  import { m } from "@reintersect/copy/messages";
  import { cn, Input, Label, Select, Switch, Textarea } from "@reintersect/ui";
  import { Match, Predicate } from "effect";
  import { propsFieldId } from "$lib/components/editor/adapters/integrationPropsForm";

  interface Props {
    idPrefix: string;
    fields: ReadonlyArray<PropsField>;
    unsupported?: ReadonlyArray<UnsupportedField>;
    values: PropsValues;
    issues: Readonly<Record<string, string>>;
    disabled?: boolean;
    onchange: (key: string, value: string | boolean) => void;
  }

  const {
    idPrefix,
    fields,
    unsupported = [],
    values,
    issues,
    disabled = false,
    onchange,
  }: Props = $props();

  const idOf = (key: string) => propsFieldId(idPrefix, key);

  const textOf = (key: string) => {
    const value = values[key];

    return Predicate.isString(value) ? value : "";
  };

  const inputModeOf = (field: PropsField) =>
    Match.value(field).pipe(
      Match.when({ kind: "number", integer: true }, () => "numeric" as const),
      Match.when({ kind: "number" }, () => "decimal" as const),
      Match.orElse(() => undefined),
    );

  const describedBy = (field: PropsField) =>
    [
      field.description === undefined ? undefined : `${idOf(field.key)}-description`,
      field.kind === "secret" && field.saved ? `${idOf(field.key)}-saved` : undefined,
      issues[field.key] === undefined ? undefined : `${idOf(field.key)}-error`,
    ]
      .filter((id) => id !== undefined)
      .join(" ") || undefined;
</script>

{#snippet heading(field: PropsField | UnsupportedField)}
  {@const id = idOf(field.key)}
  <div class="flex min-w-0 flex-col gap-1.5">
    <div class="flex items-baseline gap-2">
      {#if field.kind === "unsupported"}
        <span class="text-sm font-medium leading-none">{field.label}</span>
      {:else}
        <Label for={id}>{field.label}</Label>
      {/if}
      {#if field.kind === "secret" && field.saved}
        <span id="{id}-saved" class="text-xs leading-none text-muted-foreground">
          {m.integration_blocks_props_secret_saved()}
        </span>
      {:else if !field.required && field.kind !== "boolean"}
        <span class="text-xs leading-none text-muted-foreground">
          {m.integration_blocks_props_optional()}
        </span>
      {/if}
    </div>
    {#if field.description}
      <p id="{id}-description" class="text-pretty text-[13px] leading-[1.4] text-muted-foreground">
        {field.description}
      </p>
    {/if}
  </div>
{/snippet}

{#snippet issueLine(key: string)}
  {#if issues[key]}
    <p id="{idOf(key)}-error" class="text-[13px] leading-[1.4] text-destructive">{issues[key]}</p>
  {/if}
{/snippet}

<div class="flex flex-col gap-5">
  {#each fields as field (field.key)}
    {@const id = idOf(field.key)}
    {@const issue = issues[field.key]}
    <div class="flex flex-col gap-2">
      {#if field.kind === "boolean"}
        <div class="flex items-center justify-between gap-4">
          {@render heading(field)}
          <Switch
            {id}
            {disabled}
            class="shrink-0"
            checked={values[field.key] === true}
            onCheckedChange={(checked) => onchange(field.key, checked)}
            aria-describedby={describedBy(field)}
          />
        </div>
      {:else}
        {@render heading(field)}
        {#if field.kind === "choice"}
          {@const selected = field.choices.find((choice) => choice.id === values[field.key])}
          <Select.Root
            type="single"
            value={textOf(field.key)}
            onValueChange={(value) => onchange(field.key, value)}
            {disabled}
          >
            <Select.Trigger
              {id}
              class={cn("text-base md:text-sm", issue && "border-destructive")}
              aria-invalid={issue === undefined ? undefined : true}
              aria-describedby={describedBy(field)}
            >
              {selected?.label ?? m.integration_blocks_props_choose()}
            </Select.Trigger>
            <Select.Content>
              {#each field.choices as choice (choice.id)}
                <Select.Item value={choice.id} label={choice.label} />
              {/each}
            </Select.Content>
          </Select.Root>
        {:else if field.kind === "text" && field.multiline}
          <Textarea
            {id}
            {disabled}
            value={textOf(field.key)}
            oninput={(event) => onchange(field.key, event.currentTarget.value)}
            class={cn("min-h-24", issue && "border-destructive")}
            aria-invalid={issue === undefined ? undefined : true}
            aria-describedby={describedBy(field)}
          />
        {:else if field.kind === "secret"}
          <Input
            {id}
            {disabled}
            type="password"
            autocomplete="new-password"
            spellcheck="false"
            placeholder={field.saved ? m.integration_blocks_props_secret_keep() : undefined}
            value={textOf(field.key)}
            oninput={(event) => onchange(field.key, event.currentTarget.value)}
            class={cn(issue && "border-destructive")}
            aria-invalid={issue === undefined ? undefined : true}
            aria-describedby={describedBy(field)}
          />
        {:else}
          <Input
            {id}
            {disabled}
            inputmode={inputModeOf(field)}
            autocomplete="off"
            value={textOf(field.key)}
            oninput={(event) => onchange(field.key, event.currentTarget.value)}
            class={cn(issue && "border-destructive")}
            aria-invalid={issue === undefined ? undefined : true}
            aria-describedby={describedBy(field)}
          />
        {/if}
      {/if}
      {@render issueLine(field.key)}
    </div>
  {/each}

  {#each unsupported as field (field.key)}
    <div class="flex flex-col gap-2">
      {@render heading(field)}
      <p class="text-[13px] text-muted-foreground">{m.integration_blocks_props_unsupported()}</p>
      {@render issueLine(field.key)}
    </div>
  {/each}
</div>
