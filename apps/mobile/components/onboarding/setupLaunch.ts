import { Schema } from "effect";
import { useEffect, useRef } from "react";
import { auth } from "@/lib/auth";
import { createPreferenceStore } from "@/lib/preferenceStore";

const setupPending = createPreferenceStore({
  schema: Schema.parseJson(Schema.Boolean),
  fallback: false,
});

const storageKey = (userId: string) => `reintersect::onboarding::setup-pending::${userId}`;

export const markOnboardingSetupPending = (userId: string) => {
  setupPending.write(storageKey(userId), true);
};

export const useOnboardingSetupLaunch = (onLaunch: () => void) => {
  const userId = auth.useSession().data?.user.id;
  const launched = useRef(false);

  useEffect(() => {
    if (!userId || launched.current || !setupPending.read(storageKey(userId))) return;
    launched.current = true;
    setupPending.write(storageKey(userId), false);
    onLaunch();
  }, [userId, onLaunch]);
};
