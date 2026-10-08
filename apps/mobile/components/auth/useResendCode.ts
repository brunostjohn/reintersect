import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { auth } from "@/lib/auth";

const INITIAL_RESEND_COOLDOWN_SECONDS = 5;
const RESEND_COOLDOWN_SECONDS = 30;

export const useResendCode = (email: string, onResent: () => void) => {
  const [cooldown, setCooldown] = useState(INITIAL_RESEND_COOLDOWN_SECONDS);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const resendMutation = useMutation({
    mutationKey: ["otpResend"],
    mutationFn: async () => {
      const { error } = await auth.emailOtp.sendVerificationOtp({ email, type: "sign-in" });
      if (error) throw error;
    },
    onSuccess: () => {
      onResent();
      setCooldown(RESEND_COOLDOWN_SECONDS);
    },
    onError: (cause) => captureException(cause),
  });

  const label = () => {
    if (resendMutation.isPending) return m.auth_otp_resend_running();
    if (cooldown > 0) return m.mobile_otp_resend_cooldown({ seconds: cooldown });
    return m.mobile_app_otp_didn_t_receive_a_code();
  };

  return {
    disabled: cooldown > 0 || resendMutation.isPending,
    failed: resendMutation.isError,
    label: label(),
    resend: () => resendMutation.mutate(),
  };
};
