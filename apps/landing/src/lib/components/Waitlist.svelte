<script lang="ts">
  import { cn } from "@reintersect/ui/utils";
  import { capture, identify, type WaitlistSurface } from "$lib/analytics";
  import Icon from "$lib/components/Icon.svelte";
  import { addToWaitlist as addToWaitlistRemote } from "$lib/remote/addToWaitlist.remote";
  import { getWaitlistCount } from "$lib/remote/getWaitlistCount.remote";
  import RollingCount from "./RollingCount.svelte";

  interface Props {
    inputId?: string;
    surface?: WaitlistSurface;
  }

  type SubmissionState = "idle" | "pending" | "success" | "error";

  const { inputId, surface = "hero" }: Props = $props();

  const id = $props.id();
  const addToWaitlist = addToWaitlistRemote.for(id);
  const waitlistCount = getWaitlistCount();
  const WAITLIST_PLACEHOLDER_COUNT = 509;
  const ERROR_COPY = "That didn’t go through. Try again.";

  let submissionState = $state<SubmissionState>("idle");
  let submissionActive = $state(false);

  const emailId = $derived(inputId ?? `${id}-email`);
  const helperId = `${id}-helper`;
  const statusId = `${id}-status`;

  const shownCount = $derived.by(() => {
    const count = waitlistCount.current;

    return typeof count === "number" && Number.isFinite(count) ? count : WAITLIST_PLACEHOLDER_COUNT;
  });

  const enhancedForm = addToWaitlist.enhance(async ({ form, data, submit }) => {
    if (submissionActive || submissionState === "success") return;

    submissionActive = true;
    submissionState = "pending";

    try {
      const succeeded = await submit();

      if (!succeeded) {
        submissionState = "error";
        return;
      }

      submissionState = "success";
      form.reset();

      try {
        identify(data.email);
        capture("waitlist_joined", { email: data.email, surface });
      } catch {}
    } catch {
      submissionState = "error";
    } finally {
      submissionActive = false;
    }
  });

  const pending = $derived(submissionState === "pending" || addToWaitlist.pending > 0);
  const joined = $derived(submissionState === "success");
  const failed = $derived(submissionState === "error");
  const label = $derived.by(() => {
    if (pending) return "Joining…";
    if (joined) return "You’re on the list";
    return "Get early access";
  });
  const status = $derived.by(() => {
    if (pending) return "Joining…";
    if (joined) return "You’re on the list.";
    if (failed) return ERROR_COPY;
    return "";
  });
</script>

<form {...enhancedForm} class="w-full">
  <div class="flex w-full flex-col gap-2 sm:flex-row sm:items-start">
    <label for={emailId} class="sr-only">Email</label>

    <input
      id={emailId}
      type="email"
      name="email"
      required
      autocomplete="email"
      placeholder="you@company.com"
      aria-describedby={`${helperId} ${statusId}`}
      disabled={pending || joined}
      class="h-12 w-full min-w-0 sm:flex-1 rounded-[8px] border border-white/15 bg-white/[0.06] px-4 text-sm text-white outline-none transition-colors placeholder:text-white/45 focus:border-white/40 focus:ring-2 focus:ring-white/15 disabled:cursor-not-allowed disabled:opacity-60"
    >

    <button
      type="submit"
      disabled={pending || joined}
      class={cn(
        "flex h-12 shrink-0 items-center justify-center gap-2 rounded-[8px] bg-[#773aed] px-5 text-sm font-medium text-white transition-colors hover:bg-[#6b31d5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--page,#111113)] disabled:cursor-not-allowed disabled:opacity-60 sm:min-w-40",
        joined && "bg-[#6b31d5]",
      )}
    >
      {#if joined}
        <Icon id="check" class="size-4" />
      {:else if pending}
        <Icon id="loader-circle" class="size-4 animate-spin" />
      {/if}
      <span>{label}</span>
    </button>
  </div>

  <p id={helperId} class={cn("mt-2 min-h-5 text-sm", failed ? "text-red-300" : "text-white/55")}>
    {#if failed}
      {ERROR_COPY}
    {:else}
      <RollingCount value={shownCount} />
      people on the waitlist. We’re inviting teams gradually.
    {/if}
  </p>

  <p
    id={statusId}
    role={failed ? "alert" : "status"}
    aria-live={failed ? "assertive" : "polite"}
    aria-atomic="true"
    class="sr-only"
  >
    {status}
  </p>
</form>
