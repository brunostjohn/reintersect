<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn, Input } from "@reintersect/ui";

  interface Props {
    name: string;
    email: string;
    disabled: boolean;
    error: string | null;
  }

  let { name = $bindable(), email = $bindable(), disabled, error }: Props = $props();

  const NAME_MAX_LENGTH = 80;
  const EMAIL_MAX_LENGTH = 254;
  const FIELD =
    "h-11 rounded-full border-card-foreground/15 bg-primary-foreground/90 px-4 text-primary shadow-md backdrop-blur-lg placeholder:text-muted-foreground dark:bg-muted";
</script>

<div class="flex w-full max-w-md flex-col gap-2 @3xl/doorway:max-w-xl">
  <div class="grid gap-2 @md/doorway:grid-cols-2">
    <Input
      bind:value={name}
      name="name"
      aria-label={m.calls_guest_name_label()}
      placeholder={m.calls_guest_name_label()}
      autocomplete="name"
      maxlength={NAME_MAX_LENGTH}
      required
      {disabled}
      aria-invalid={error !== null}
      aria-describedby={error === null ? "guest-call-email-note" : "guest-call-error"}
      class={FIELD}
    />
    <Input
      bind:value={email}
      name="email"
      type="email"
      inputmode="email"
      aria-label={m.calls_guest_email_label()}
      placeholder={m.calls_guest_email_label()}
      autocomplete="email"
      maxlength={EMAIL_MAX_LENGTH}
      required
      {disabled}
      aria-describedby={error === null ? "guest-call-email-note" : "guest-call-error"}
      class={FIELD}
    />
  </div>

  <p
    id={error === null ? "guest-call-email-note" : "guest-call-error"}
    role={error === null ? undefined : "alert"}
    class={cn(
      "mx-auto rounded-full bg-background/60 px-3 py-0.5 text-center text-[11px] font-medium backdrop-blur-md @3xl/doorway:bg-transparent @3xl/doorway:backdrop-blur-none",
      error === null ? "text-muted-foreground" : "text-destructive dark:text-red-400",
    )}
  >
    {error ?? m.calls_guest_email_note()}
  </p>
</div>
