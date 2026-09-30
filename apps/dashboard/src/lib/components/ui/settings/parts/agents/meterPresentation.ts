import type { AccountMeter, MeterTone, MeterWindow } from "./accountUsage";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";
import { formatResetIn } from "$lib/components/agents/parts/agentErrorPresentation";

export const meterLabel = (window: MeterWindow) =>
  Match.value(window).pipe(
    Match.when({ kind: "session" }, () => m.settings_agents_usage_session()),
    Match.when({ kind: "weekly" }, () => m.settings_agents_usage_weekly()),
    Match.when({ kind: "scoped" }, ({ label }) => m.settings_agents_usage_scoped_weekly({ label })),
    Match.exhaustive,
  );

export const meterResetsIn = (meter: AccountMeter, now: Date) =>
  meter.resetsAt === null
    ? null
    : formatResetIn(meter.resetsAt.getTime() / 1000, now.getTime() / 1000);

export const meterResets = (meter: AccountMeter, now: Date) => {
  const resetsIn = meterResetsIn(meter, now);

  return resetsIn === null ? null : m.settings_agents_usage_resets({ resetsIn });
};

export const meterToneClasses = (tone: MeterTone) =>
  Match.value(tone).pipe(
    Match.when("normal", () => ({
      figure: "text-foreground",
      bar: "[&>div]:bg-muted-foreground",
    })),
    Match.when("warning", () => ({
      figure: "text-amber-700 dark:text-amber-300",
      bar: "[&>div]:bg-amber-500 dark:[&>div]:bg-amber-400",
    })),
    Match.when("critical", () => ({
      figure: "text-red-700 dark:text-red-400",
      bar: "[&>div]:bg-destructive",
    })),
    Match.exhaustive,
  );
