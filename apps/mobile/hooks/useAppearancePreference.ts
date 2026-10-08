import * as SecureStore from "expo-secure-store";
import { useColorScheme } from "nativewind";
import { useEffect, useState } from "react";

const APPEARANCE_KEY = "reintersect.appearance";

export type AppearancePreference = "light" | "dark" | "system";

const isAppearancePreference = (value: string | null): value is AppearancePreference =>
  value === "light" || value === "dark" || value === "system";

export const useAppearancePreference = () => {
  const { setColorScheme } = useColorScheme();
  const [preference, setPreference] = useState<AppearancePreference>("system");

  useEffect(() => {
    SecureStore.getItemAsync(APPEARANCE_KEY)
      .then((stored) => {
        if (!isAppearancePreference(stored)) return;
        setPreference(stored);
        setColorScheme(stored);
      })
      .catch(() => undefined);
  }, [setColorScheme]);

  const choose = async (next: AppearancePreference) => {
    setColorScheme(next);
    setPreference(next);
    await SecureStore.setItemAsync(APPEARANCE_KEY, next);
  };

  return { preference, choose };
};
