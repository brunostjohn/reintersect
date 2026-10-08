import * as SecureStore from "expo-secure-store";
import { useEffect, useRef } from "react";
import { auth } from "@/lib/auth";

const storageKey = (userId: string) => `reintersect.onboarding.setup.${userId}`;

export const markOnboardingSetupPending = (userId: string) => {
  SecureStore.setItem(storageKey(userId), "pending");
};

const isOnboardingSetupPending = (userId: string) =>
  SecureStore.getItem(storageKey(userId)) === "pending";

const clearOnboardingSetupPending = (userId: string) =>
  SecureStore.deleteItemAsync(storageKey(userId));

export const useOnboardingSetupLaunch = (onLaunch: () => void) => {
  const userId = auth.useSession().data?.user.id;
  const launched = useRef(false);

  useEffect(() => {
    if (!userId || launched.current || !isOnboardingSetupPending(userId)) return;
    launched.current = true;
    void clearOnboardingSetupPending(userId);
    onLaunch();
  }, [userId, onLaunch]);
};
