import { default as pino } from "pino";
import { dev } from "./dev";
import { Resource } from "sst";
import axiomTransport from "@axiomhq/pino";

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
    : axiomTransport({
        dataset: process.env.AXIOM_DATASET!,
        token: Resource.AXIOM_TOKEN.value,
      })
);
