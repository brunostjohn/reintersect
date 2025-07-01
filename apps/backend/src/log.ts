import { default as pino } from "pino";
import { dev } from "./dev";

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
    : {}
);
