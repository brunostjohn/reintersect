import { dev } from "@reintersect/effect/utils";
import { Logger } from "effect";
import { default as pino, transport } from "pino";
import { env } from "@/env";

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
          dataset: env.AXIOM_DATASET,
          token: env.AXIOM_TOKEN,
        },
      }),
);

const effectLog = Logger.make(
  ({ logLevel, message, context, cause, fiberId, annotations, date, spans }) => {
    switch (logLevel.label) {
      case "ALL": {
        log.debug({ context, cause, fiberId, annotations, date, spans }, message as string);
        break;
      }
      case "TRACE": {
        log.debug({ context, cause, fiberId, annotations, date, spans }, message as string);
        break;
      }
      case "DEBUG": {
        log.debug({ context, cause, fiberId, annotations, date, spans }, message as string);
        break;
      }
      case "INFO": {
        log.info({ context, cause, fiberId, annotations, date, spans }, message as string);
        break;
      }
      case "WARN": {
        log.warn({ context, cause, fiberId, annotations, date, spans }, message as string);
        break;
      }
      case "ERROR": {
        log.error({ context, cause, fiberId, annotations, date, spans }, message as string);
        break;
      }
      case "FATAL": {
        log.fatal({ context, cause, fiberId, annotations, date, spans }, message as string);
        break;
      }
      case "OFF": {
        break;
      }
      default: {
        log.info({ context, cause, fiberId, annotations, date, spans }, message as string);
        break;
      }
    }
  },
);

export const LoggerLayer = Logger.replace(Logger.defaultLogger, effectLog);
