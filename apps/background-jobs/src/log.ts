import { dev } from "@reintersect/effect/utils";
import { pino, transport } from "pino";
import { env } from "@/env";

export const log = pino(
  dev
    ? {
        name: "worker",
        level: "debug",
        transport: {
          target: "pino-pretty",
          options: {
            colorize: true,
          },
        },
      }
    : { level: "info" },
  dev
    ? undefined
    : transport({
        target: "@axiomhq/pino",
        options: {
          dataset: env.AXIOM_DATASET,
          token: env.AXIOM_TOKEN,
        },
      }),
);
