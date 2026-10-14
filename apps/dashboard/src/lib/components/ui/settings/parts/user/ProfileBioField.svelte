<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { MEMBER_BIO_MAX, normalizeBio } from "@reintersect/effect/schema";
  import { cn, Textarea } from "@reintersect/ui";
  import { useDebounce, watch } from "runed";
  import { untrack } from "svelte";

  interface Props {
    value: string | null;
    failure?: string;
    onsave: (bio: string | null) => void;
  }

  const { value, failure, onsave }: Props = $props();

  const SAVE_DEBOUNCE_MS = 500;
  const COUNTER_WARNING = MEMBER_BIO_MAX - 20;

  let draft = $state(untrack(() => value ?? ""));
  let focused = $state(false);
  let saved = untrack(() => value);

  const length = $derived(draft.length);
  const tooLong = $derived(length > MEMBER_BIO_MAX);
  const message = $derived(
    tooLong ? m.member_profile_bio_too_long({ max: MEMBER_BIO_MAX }) : failure,
  );

  const commit = useDebounce(() => {
    const next = normalizeBio(draft);

    if (tooLong || next === saved) return;

    saved = next;
    onsave(next);
  }, SAVE_DEBOUNCE_MS);

  watch(
    () => value,
    (next) => {
      saved = next;
      if (!focused) draft = next ?? "";
    },
    { lazy: true },
  );
</script>

<div class="min-w-0 px-4 pt-4 pb-2 @sm:px-5">
  <label for="profile-bio" class="block text-sm font-medium">{m.member_profile_bio_label()}</label>
  <Textarea
    id="profile-bio"
    bind:value={draft}
    rows={3}
    placeholder={m.member_profile_bio_placeholder()}
    aria-invalid={message !== undefined || undefined}
    aria-describedby="profile-bio-line"
    class="mt-1.5 min-h-[84px] resize-none rounded-md bg-transparent px-3 py-2 text-base leading-5 md:text-[13px]"
    oninput={() => void commit()}
    onfocus={() => {
      focused = true;
    }}
    onblur={() => {
      focused = false;
      void commit();
    }}
  />
  <p
    id="profile-bio-line"
    class="flex min-h-6 items-start justify-between gap-3 pt-1 text-[13px] leading-5"
  >
    <span
      class={cn("min-w-0 text-pretty", message ? "text-destructive" : "text-muted-foreground")}
      role={message ? "alert" : undefined}
    >
      {message ?? m.member_profile_bio_hint()}
    </span>
    <span
      class={cn(
        "shrink-0 tabular-nums",
        tooLong && "text-destructive",
        !tooLong && length >= COUNTER_WARNING && "text-foreground",
        length < COUNTER_WARNING && "text-muted-foreground",
      )}
    >
      <span aria-hidden="true">
        {m.member_profile_bio_count({ count: length, max: MEMBER_BIO_MAX })}
      </span>
      <span class="sr-only">
        {m.member_profile_bio_counter({ count: length, max: MEMBER_BIO_MAX })}
      </span>
    </span>
  </p>
</div>
