<script lang="ts">
  import CheckIcon from "@lucide/svelte/icons/check";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { useActionFeedback } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { onMount } from "svelte";
  import { fly } from "svelte/transition";
  import { auth } from "$lib/authClient";
  import { refreshConnectInviteClaim } from "$lib/components/auth/connectInviteClaim";

  interface Props {
    email: string;
    connectInvite?: string;
    initialCooldownSeconds?: number;
    resendCooldownSeconds?: number;
    onResent: () => Promise<void> | void;
  }

  const {
    email,
    connectInvite,
    initialCooldownSeconds = 5,
    resendCooldownSeconds = 30,
    onResent,
  }: Props = $props();

  let resendCooldown = $state(0);
  let resendCooldownInterval: ReturnType<typeof setInterval> | undefined;

  const resendOTPFeedback = useActionFeedback(() => ({
    tooltips: {
      idle: m.auth_otp_resend_idle(),
      running: m.auth_otp_resend_running(),
      completed: m.auth_otp_resend_completed(),
      errorToast: m.auth_otp_resend_failed(),
    },
  }));

  const clearResendCooldown = () => {
    if (!resendCooldownInterval) return;

    clearInterval(resendCooldownInterval);
    resendCooldownInterval = undefined;
  };

  const startResendCooldown = (seconds = resendCooldownSeconds) => {
    clearResendCooldown();
    resendCooldown = seconds;

    resendCooldownInterval = setInterval(() => {
      resendCooldown = Math.max(0, resendCooldown - 1);

      if (resendCooldown === 0) {
        clearResendCooldown();
      }
    }, 1000);
  };

  const buttonLabel = $derived.by(() => {
    if (resendCooldown > 0 && resendOTPFeedback.status === "idle")
      return m.auth_otp_resend_cooldown();
    return resendOTPFeedback.tooltip;
  });

  const buttonState = $derived.by(() => {
    if (resendOTPFeedback.status !== "idle") return resendOTPFeedback.status;
    if (resendCooldown > 0) return "cooldown";
    return "idle";
  });

  const resendOTP = async () => {
    if (resendOTPFeedback.running || resendCooldown > 0) return;

    await resendOTPFeedback
      .run(async () => {
        if (connectInvite) await refreshConnectInviteClaim(connectInvite);

        const { error } = await auth.emailOtp.sendVerificationOtp({
          email,
          type: "sign-in",
        });

        if (error) {
          throw error;
        }

        await onResent();
        startResendCooldown();
      })
      .catch((error) => {
        captureException(error);
      });
  };

  onMount(() => {
    startResendCooldown(initialCooldownSeconds);

    return () => {
      clearResendCooldown();
    };
  });
</script>

<button
  type="button"
  onclick={resendOTP}
  disabled={resendOTPFeedback.running || resendCooldown > 0}
  class="flex min-h-6 w-fit items-center text-center text-sm leading-6 text-muted-foreground transition-colors hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
>
  <span class="grid items-center justify-center">
    {#key buttonState}
      <span
        in:fly={{ y: 4, duration: 150 }}
        out:fly={{ y: -4, duration: 150 }}
        class="col-start-1 row-start-1 inline-flex items-center justify-center gap-1 whitespace-nowrap"
      >
        {#if resendOTPFeedback.completed}
          <CheckIcon class="size-4 text-green-600 dark:text-green-400" />
        {:else if resendOTPFeedback.running}
          <LoaderCircle class="size-4 animate-spin" />
        {/if}
        <span>{buttonLabel}</span>
        {#if resendCooldown > 0 && resendOTPFeedback.status === "idle"}
          <span class="inline-block min-w-[2ch] text-left tabular-nums"
            >{m.common_time_seconds_compact({ seconds: resendCooldown })}</span
          >
        {/if}
      </span>
    {/key}
  </span>
</button>
