import { Axiom } from "@axiomhq/js";
import { AxiomJSTransport, Logger as AxiomLogger, ConsoleTransport } from "@axiomhq/logging";
import { dev } from "@reintersect/effect/utils";
import { Logger } from "effect";
import { env } from "@/env";

const axiom = dev
  ? undefined
  : new Axiom({
      token: env.AXIOM_TOKEN,
    });

export const log = new AxiomLogger({
  transports: dev
    ? [new ConsoleTransport({ prettyPrint: true })]
    : [
        new AxiomJSTransport({
          dataset: env.AXIOM_DATASET,
          axiom: axiom!,
        }),
        new ConsoleTransport({
          prettyPrint: true,
        }),
      ],
});

const effectLog = Logger.make(
  ({ logLevel, message, context, cause, fiberId, annotations, date, spans }) => {
    switch (logLevel.label) {
      case "ALL": {
        log.debug(message as string, { context, cause, fiberId, annotations, date, spans });
        break;
      }
      case "TRACE": {
        log.debug(message as string, { context, cause, fiberId, annotations, date, spans });
        break;
      }
      case "DEBUG": {
        log.debug(message as string, { context, cause, fiberId, annotations, date, spans });
        break;
      }
      case "INFO": {
        log.info(message as string, { context, cause, fiberId, annotations, date, spans });
        break;
      }
      case "WARN": {
        log.warn(message as string, { context, cause, fiberId, annotations, date, spans });
        break;
      }
      case "ERROR": {
        log.error(message as string, { context, cause, fiberId, annotations, date, spans });
        break;
      }
      case "FATAL": {
        log.error(message as string, {
          context,
          cause,
          fiberId,
          annotations,
          date,
          spans,
          fatal: true,
        });
        break;
      }
      case "OFF": {
        break;
      }
      default: {
        log.info(message as string, { context, cause, fiberId, annotations, date, spans });
        break;
      }
    }
  },
);

export const LoggerLayer = Logger.replace(Logger.defaultLogger, effectLog);
