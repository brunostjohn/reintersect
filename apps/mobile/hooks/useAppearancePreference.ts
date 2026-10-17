import { Schema } from "effect";
import { useColorScheme } from "nativewind";
import { useEffect } from "react";
import { createPreferenceStore, usePreference } from "@/lib/preferenceStore";

const APPEARANCE_KEY = "reintersect::preferences::appearance";

const AppearanceSchema = Schema.Literal("light", "dark", "system");

export type AppearancePreference = typeof AppearanceSchema.Type;

const appearances = createPreferenceStore({ schema: AppearanceSchema, fallback: "system" });

export const useAppearancePreference = () => {
  const { setColorScheme } = useColorScheme();
  const preference = usePreference(appearances, APPEARANCE_KEY);

  useEffect(() => {
    setColorScheme(preference);
  }, [preference, setColorScheme]);

  const choose = (next: AppearancePreference) => appearances.write(APPEARANCE_KEY, next);

  return { preference, choose };
};
