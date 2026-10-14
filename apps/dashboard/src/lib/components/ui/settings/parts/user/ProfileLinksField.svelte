<script module lang="ts">
  import { Array, Option } from "effect";

  interface LinkDraft {
    readonly id: string;
    value: string;
  }

  const toDrafts = (links: ReadonlyArray<string>) =>
    Array.map(links, (value): LinkDraft => ({ id: crypto.randomUUID(), value }));
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import Plus from "@lucide/svelte/icons/plus";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import {
    detectProfileLinkKind,
    MEMBER_PROFILE_LINKS_MAX,
    normalizeProfileLink,
  } from "@reintersect/effect/schema";
  import { Button, Input } from "@reintersect/ui";
  import { useDebounce, watch } from "runed";
  import { untrack } from "svelte";
  import ProfileLinkGlyph from "$lib/components/identity/ProfileLinkGlyph.svelte";

  interface Props {
    links: ReadonlyArray<string>;
    failure?: string;
    onsave: (links: Array<string>) => void;
  }

  const { links, failure, onsave }: Props = $props();

  const SAVE_DEBOUNCE_MS = 500;

  let drafts = $state<Array<LinkDraft>>(untrack(() => toDrafts(links)));
  let focused = $state(false);
  let focusId = $state<string | null>(null);
  let invalidIds = $state<ReadonlyArray<string>>([]);
  let saved = untrack(() => Array.join(links, "\n"));

  const full = $derived(drafts.length >= MEMBER_PROFILE_LINKS_MAX);

  const isInvalid = (id: string) => Array.contains(invalidIds, id);

  const save = () => {
    const checked = Array.filterMap(drafts, (draft) =>
      draft.value.trim().length > 0
        ? Option.some({ id: draft.id, link: normalizeProfileLink(draft.value) })
        : Option.none(),
    );

    invalidIds = Array.filterMap(checked, ({ id, link }) =>
      Option.isNone(link) ? Option.some(id) : Option.none(),
    );
    if (invalidIds.length > 0) return;

    const next = Array.dedupe(Array.getSomes(Array.map(checked, ({ link }) => link)));
    const key = Array.join(next, "\n");

    if (key === saved) return;

    saved = key;
    onsave(next);
  };

  const commit = useDebounce(save, SAVE_DEBOUNCE_MS);

  const add = () => {
    const draft: LinkDraft = { id: crypto.randomUUID(), value: "" };

    drafts = [...drafts, draft];
    focusId = draft.id;
  };

  const remove = (id: string) => {
    drafts = Array.filter(drafts, (draft) => draft.id !== id);
    save();
  };

  const focusWhenAdded =
    (id: string): Attachment<HTMLInputElement> =>
    (input) => {
      if (focusId !== id) return;

      input.focus();
      focusId = null;
    };

  watch(
    () => links,
    (next) => {
      saved = Array.join(next, "\n");
      if (!focused) drafts = toDrafts(next);
    },
    { lazy: true },
  );
</script>

<fieldset class="min-w-0 px-4 pt-4 pb-2 @sm:px-5" data-profile-links-field="">
  <legend class="float-left w-full text-sm font-medium">{m.member_profile_links_label()}</legend>
  <p class="clear-left mt-px text-pretty text-[13px] text-muted-foreground">
    {m.member_profile_links_hint({ max: MEMBER_PROFILE_LINKS_MAX })}
  </p>

  {#if drafts.length > 0}
    <ul class="mt-2.5 flex flex-col gap-2">
      {#each drafts as draft, index (draft.id)}
        {@const kind = Option.match(normalizeProfileLink(draft.value), {
          onNone: () => "website" as const,
          onSome: detectProfileLinkKind,
        })}
        <li class="min-w-0">
          <div class="flex min-w-0 items-center gap-2">
            <span
              class="flex size-4 shrink-0 items-center justify-center text-muted-foreground"
              aria-hidden="true"
            >
              <ProfileLinkGlyph {kind} />
            </span>
            <Input
              bind:value={drafts[index].value}
              type="url"
              inputmode="url"
              autocomplete="url"
              spellcheck={false}
              placeholder={m.member_profile_links_placeholder()}
              aria-label={m.member_profile_links_item_label({ position: index + 1 })}
              aria-invalid={isInvalid(draft.id) || undefined}
              aria-describedby={isInvalid(draft.id) ? `profile-link-${draft.id}-error` : undefined}
              class="h-9 min-w-0 flex-1 rounded-md bg-transparent px-3 text-base md:text-[13px]"
              oninput={() => {
                invalidIds = Array.filter(invalidIds, (id) => id !== draft.id);
                void commit();
              }}
              onfocus={() => {
                focused = true;
              }}
              onblur={() => {
                focused = false;
                save();
              }}
              {@attach focusWhenAdded(draft.id)}
            />
            <Button
              variant="ghost"
              size="icon"
              class="size-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
              aria-label={m.member_profile_links_remove({ position: index + 1 })}
              onclick={() => remove(draft.id)}
            >
              <X class="size-4" />
            </Button>
          </div>
          {#if isInvalid(draft.id)}
            <p
              id={`profile-link-${draft.id}-error`}
              role="alert"
              class="pt-1 pl-6 text-[13px] leading-5 text-destructive"
            >
              {m.member_profile_links_invalid()}
            </p>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  <div class="mt-2 flex min-h-8 items-center justify-between gap-3">
    {#if full}
      <p class="text-[13px] leading-5 text-muted-foreground">
        {m.member_profile_links_full({ max: MEMBER_PROFILE_LINKS_MAX })}
      </p>
    {:else}
      <Button
        variant="ghost"
        size="sm"
        class="-ml-2 h-8 gap-1.5 px-2 text-[13px] text-muted-foreground hover:text-foreground"
        onclick={add}
      >
        <Plus class="size-3.5" />
        {m.member_profile_links_add()}
      </Button>
    {/if}
    {#if failure}
      <p role="alert" class="text-right text-[13px] leading-5 text-destructive">{failure}</p>
    {/if}
  </div>
</fieldset>
