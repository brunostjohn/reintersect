import { default as pino, transport } from "pino";
import { dev } from "./dev";
import { Resource } from "sst";
import "@axiomhq/pino";

export const log = pino(
  dev
    ? {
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
          dataset: process.env.AXIOM_DATASET,
          token: Resource.AXIOM_TOKEN.value,
        },
      })
);
