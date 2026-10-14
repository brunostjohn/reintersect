<script module lang="ts">
  import type { useActionFeedback as UseActionFeedback } from "@reintersect/ui";

  interface ContactRow {
    readonly kind: "email" | "phone";
    readonly value: string;
    readonly href: string;
    readonly copyLabel: string;
    readonly openLabel: string;
    readonly feedback: ReturnType<typeof UseActionFeedback>;
  }
</script>

<script lang="ts">
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import Check from "@lucide/svelte/icons/check";
  import Mail from "@lucide/svelte/icons/mail";
  import Phone from "@lucide/svelte/icons/phone";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { phoneHref } from "@reintersect/effect/schema";
  import { cn, copyTextToClipboard, useActionFeedback } from "@reintersect/ui";
  import { Array, Option } from "effect";
  import { copyFeedbackOptions } from "$lib/components/copyFeedback/copyFeedbackOptions";

  interface Props {
    email: string | null;
    phone: string | null;
  }

  const { email, phone }: Props = $props();

  const emailFeedback = useActionFeedback(() =>
    copyFeedbackOptions({ label: m.member_profile_copy_email() }),
  );
  const phoneFeedback = useActionFeedback(() =>
    copyFeedbackOptions({ label: m.member_profile_copy_phone() }),
  );

  const rows = $derived(
    Array.getSomes([
      Option.map(
        Option.fromNullable(email),
        (value): ContactRow => ({
          kind: "email",
          value,
          href: `mailto:${value}`,
          copyLabel: m.member_profile_copy_email_value({ email: value }),
          openLabel: m.member_profile_send_email(),
          feedback: emailFeedback,
        }),
      ),
      Option.map(
        Option.fromNullable(phone),
        (value): ContactRow => ({
          kind: "phone",
          value,
          href: phoneHref(value),
          copyLabel: m.member_profile_copy_phone_value({ phone: value }),
          openLabel: m.member_profile_call_phone(),
          feedback: phoneFeedback,
        }),
      ),
    ]),
  );

  const copy = (row: ContactRow) => {
    if (row.feedback.running) return;

    void row.feedback.run(() => copyTextToClipboard(row.value)).catch(() => undefined);
  };
</script>

{#if rows.length > 0}
  <ul class="flex min-w-0 flex-col" aria-label={m.member_profile_contact_label()}>
    {#each rows as row (row.kind)}
      <li class="flex h-7 min-w-0 items-center gap-1" data-profile-contact={row.kind}>
        <button
          type="button"
          class="-ml-1 flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md px-1 text-left text-[13px] text-foreground/85 transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={row.copyLabel}
          onclick={() => copy(row)}
        >
          <span
            class={cn(
              "flex size-4 shrink-0 items-center justify-center text-muted-foreground",
              row.feedback.completed && "text-green-600 dark:text-green-400",
              row.feedback.failed && "text-destructive",
            )}
            aria-hidden="true"
          >
            {#if row.feedback.completed}
              <Check class="size-3.5" />
            {:else if row.feedback.failed}
              <X class="size-3.5" />
            {:else if row.kind === "email"}
              <Mail class="size-3.5" />
            {:else}
              <Phone class="size-3.5" />
            {/if}
          </span>
          <span class="min-w-0 truncate">{row.value}</span>
        </button>
        <a
          href={row.href}
          class="flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/[0.08] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={row.openLabel}
          data-profile-contact-open={row.kind}
        >
          <ArrowUpRight class="size-3.5" aria-hidden="true" />
        </a>
      </li>
    {/each}
  </ul>
  <span class="sr-only" aria-live="polite">
    {#if emailFeedback.completed || phoneFeedback.completed}
      {m.common_status_copied()}
    {/if}
  </span>
{/if}
