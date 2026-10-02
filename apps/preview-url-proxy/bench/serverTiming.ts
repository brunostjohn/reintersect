import type { ReiTimingName } from "./types.ts";
import { Array, Option, pipe, Record, Schema } from "effect";

const TimingName = Schema.Literal("rei-auth", "rei-upstream", "rei-app");

const DurationMs = Schema.NumberFromString.pipe(Schema.finite());

const unquote = (value: string) => value.trim().replace(/^"(.*)"$/, "$1");

const parseMetric = (raw: string) => {
  const [name = "", ...parameters] = raw.split(";").map((part) => part.trim());
  const values = Record.fromEntries(
    parameters.map((parameter) => {
      const [key = "", value = ""] = parameter.split("=");
      return [key.trim().toLowerCase(), unquote(value)] as const;
    }),
  );

  return Schema.decodeUnknownOption(TimingName)(name).pipe(
    Option.map((timingName) => ({
      name: timingName,
      durationMs: Record.get(values, "dur").pipe(
        Option.flatMap(Schema.decodeOption(DurationMs)),
        Option.getOrElse(() => 0),
      ),
      desc: Record.get(values, "desc"),
    })),
  );
};

export const sumServerTiming = (headers: ReadonlyArray<string>) => {
  const metrics = pipe(
    headers,
    Array.flatMap((header) => header.split(/[,\n]/)),
    Array.filterMap(parseMetric),
  );
  const total = (name: ReiTimingName) =>
    pipe(
      metrics,
      Array.filter((metric) => metric.name === name),
      Array.reduce(0, (sum, metric) => sum + metric.durationMs),
    );

  return {
    durationMs: {
      "rei-auth": total("rei-auth"),
      "rei-upstream": total("rei-upstream"),
      "rei-app": total("rei-app"),
    },
    authByDesc: pipe(
      metrics,
      Array.filter((metric) => metric.name === "rei-auth"),
      Array.groupBy((metric) => Option.getOrElse(metric.desc, () => "none")),
      Record.map((group) => group.length),
    ),
  };
};
