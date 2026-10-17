import { Schema } from "effect";
import { useEffect } from "react";
import { useActiveMemberIds } from "@/lib/member";
import { createPreferenceStore, usePreference } from "@/lib/preferenceStore";

const CachedFlagSchema = Schema.Literal("on", "off", "unknown");

const cachedFlags = createPreferenceStore({ schema: CachedFlagSchema, fallback: "unknown" });

export type CachedFlagName = "agents" | "circle-chat";

export interface CachedFlagOptions {
  readonly name: CachedFlagName;
  readonly live: boolean | null | undefined;
}

export const useCachedFlag = ({ name, live }: CachedFlagOptions) => {
  const { userId, orgId } = useActiveMemberIds();
  const key = `reintersect::flags::${name}::${userId}:${orgId}`;
  const cached = usePreference(cachedFlags, key);
  const settled = live === true || live === false;

  useEffect(() => {
    if (!settled) return;

    const next = live ? "on" : "off";

    if (next !== cached) cachedFlags.write(key, next);
  }, [cached, key, live, settled]);

  if (settled) return live === true;
  if (cached === "unknown") return undefined;

  return cached === "on";
};
