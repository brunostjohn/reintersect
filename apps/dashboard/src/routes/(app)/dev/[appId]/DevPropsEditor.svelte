<script lang="ts">
  import type { PropsIssue } from "$lib/components/editor/adapters/integrationPropsForm";
  import type { PlaygroundIssue } from "./playgroundFailures";
  import type {
    PlaygroundAppliedProps,
    PlaygroundDraftProblem,
    PlaygroundFixture,
  } from "./playgroundProps";
  import Play from "@lucide/svelte/icons/play";
  import { m } from "@reintersect/copy/messages";
  import { Button, Tabs, Textarea } from "@reintersect/ui";
  import { Array, Either, Option, Record } from "effect";
  import { useDebounce } from "runed";
  import { untrack } from "svelte";
  import {
    propsFieldId,
    propsFormOf,
    propsFromValues,
  } from "$lib/components/editor/adapters/integrationPropsForm";
  import IntegrationPropsFields from "$lib/components/editor/integrations/IntegrationPropsFields.svelte";
  import DevPropsNote from "./DevPropsNote.svelte";
  import { attachIssues, formExpresses, propsWithValues, valuesFromProps } from "./playgroundForm";
  import { parsePlaygroundProps } from "./playgroundProps";

  type PropsView = "form" | "json";

  const NO_PROBLEMS: { readonly [key: string]: PropsIssue } = {};

  interface Props {
    schema: unknown;
    fixture: PlaygroundFixture;
    rejected: ReadonlyArray<PlaygroundIssue> | undefined;
    rendering: boolean;
    onApply: (next: PlaygroundAppliedProps) => void;
    onRender: (next: PlaygroundAppliedProps) => void;
  }

  const { schema, fixture, rejected, rendering, onApply, onRender }: Props = $props();

  const idPrefix = $props.id();
  const { draft: fixtureDraft, complete: fixtureComplete } = untrack(() => fixture);
  const form = untrack(() => propsFormOf(schema));
  const expressive = formExpresses(form);
  const empty = expressive && form.fields.length === 0;
  const propsOf = (text: string) =>
    Either.match(parsePlaygroundProps(text), {
      onLeft: () => ({}),
      onRight: ({ props }) => props,
    });
  const fixtureValues = valuesFromProps(form, propsOf(fixtureDraft));

  let view = $state<PropsView>(expressive ? "form" : "json");
  let draft = $state(fixtureDraft);
  let values = $state(fixtureValues);
  let problem = $state<PlaygroundDraftProblem>();
  let fieldProblems = $state<{ readonly [key: string]: string }>({});
  let editor = $state<HTMLTextAreaElement | null>(null);

  const attached = $derived(attachIssues(form, rejected ?? []));
  const fieldIssues = $derived({ ...attached.fields, ...fieldProblems });
  const noteIssues = $derived(view === "form" ? attached.loose : rejected);
  const hint = $derived.by(() => {
    if (!expressive) return m.apps_playground_props_json_only();

    return fixtureComplete
      ? m.apps_playground_props_hint_fixture()
      : m.apps_playground_props_hint_missing();
  });

  const problemLabel = (issue: PropsIssue) =>
    issue === "number"
      ? m.integration_blocks_props_number()
      : m.integration_blocks_props_required();

  const problemsOf = () =>
    Either.match(propsFromValues(form, values), {
      onLeft: (problems) => problems,
      onRight: () => NO_PROBLEMS,
    });

  const renderLive = useDebounce(() => {
    if (view === "form" && Either.isLeft(propsFromValues(form, values))) return;

    Either.match(parsePlaygroundProps(draft), { onLeft: () => undefined, onRight: onApply });
  }, 500);

  const change = (key: string, value: string | boolean) => {
    values = { ...values, [key]: value };
    draft = JSON.stringify(propsWithValues({ form, values, base: propsOf(draft) }), null, 2);
    fieldProblems = Option.match(Record.get(problemsOf(), key), {
      onNone: () => Record.remove(fieldProblems, key),
      onSome: (issue) => ({ ...fieldProblems, [key]: problemLabel(issue) }),
    });
    void renderLive();
  };

  const edit = () => {
    problem = undefined;
    void renderLive();
  };

  const switchView = (next: string) => {
    if (next !== "form") {
      view = "json";
      return;
    }

    Either.match(parsePlaygroundProps(draft), {
      onLeft: (reason) => {
        problem = reason;
        editor?.focus();
      },
      onRight: ({ props }) => {
        values = valuesFromProps(form, props);
        problem = undefined;
        fieldProblems = {};
        view = "form";
      },
    });
  };

  const reset = () => {
    draft = fixtureDraft;
    values = fixtureValues;
    problem = undefined;
    fieldProblems = {};
    void renderLive();
  };

  const renderDraft = () =>
    Either.match(parsePlaygroundProps(draft), {
      onLeft: (reason) => {
        problem = reason;
        editor?.focus();
      },
      onRight: (next) => {
        problem = undefined;
        onRender(next);
      },
    });

  const submit = (event: SubmitEvent) => {
    event.preventDefault();

    if (view === "json") return renderDraft();

    const problems = problemsOf();

    fieldProblems = Record.map(problems, problemLabel);
    Option.match(Array.head(Record.keys(problems)), {
      onNone: renderDraft,
      onSome: (key) => document.getElementById(propsFieldId(idPrefix, key))?.focus(),
    });
  };

  const renderOnShortcut = (event: KeyboardEvent & { currentTarget: HTMLTextAreaElement }) => {
    if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;

    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  };
</script>

<form
  class="flex min-w-0 flex-col gap-3"
  aria-labelledby="{idPrefix}-heading"
  autocomplete="off"
  onsubmit={submit}
  novalidate
>
  <Tabs.Root bind:value={() => view, switchView} class="flex min-w-0 flex-col gap-3">
    <div class="flex min-h-8 items-center justify-between gap-2">
      <h4 id="{idPrefix}-heading" class="text-sm font-medium leading-none">
        {m.apps_playground_props_label()}
      </h4>
      {#if expressive && !empty}
        <Tabs.List aria-label={m.apps_playground_props_view_label()} class="h-8 w-fit p-0.5">
          <Tabs.Trigger value="form" class="h-7 px-2.5 py-0 text-[13px]">
            {m.apps_playground_props_view_form()}
          </Tabs.Trigger>
          <Tabs.Trigger value="json" class="h-7 px-2.5 py-0 text-[13px]">
            {m.apps_playground_props_view_json()}
          </Tabs.Trigger>
        </Tabs.List>
      {/if}
    </div>

    {#if empty}
      <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
        {m.apps_playground_props_none()}
      </p>
    {:else}
      {#if expressive}
        <Tabs.Content value="form" class="mt-0 min-w-0 rounded-md data-[state=inactive]:hidden">
          <IntegrationPropsFields
            {idPrefix}
            fields={form.fields}
            {values}
            issues={fieldIssues}
            onchange={change}
          />
        </Tabs.Content>
      {/if}
      <Tabs.Content value="json" class="mt-0 min-w-0 rounded-md data-[state=inactive]:hidden">
        <Textarea
          bind:ref={editor}
          bind:value={draft}
          spellcheck="false"
          autocapitalize="off"
          autocomplete="off"
          class="min-h-56 resize-y font-mono text-base leading-relaxed aria-[invalid=true]:border-destructive/60 md:text-[13px]"
          aria-labelledby="{idPrefix}-heading"
          aria-invalid={problem === undefined && !rejected?.length ? undefined : true}
          aria-describedby="{idPrefix}-note"
          oninput={edit}
          onkeydown={renderOnShortcut}
        />
      </Tabs.Content>
      <DevPropsNote id="{idPrefix}-note" {problem} rejected={noteIssues} {hint} />
    {/if}
  </Tabs.Root>

  <div class="flex items-center justify-end gap-1">
    {#if draft !== fixtureDraft}
      <Button
        type="button"
        variant="ghost"
        class="h-8 rounded-full px-3 text-[13px] text-muted-foreground"
        onclick={reset}
      >
        {m.apps_playground_props_reset()}
      </Button>
    {/if}
    <Button
      type="submit"
      class="h-8 gap-1.5 rounded-full bg-brand-600 pe-3.5 ps-3 text-[13px] text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80 [&_svg]:size-3.5"
      disabled={rendering}
    >
      <Play class="fill-current" aria-hidden="true" />
      {m.apps_playground_props_render()}
    </Button>
  </div>
</form>
