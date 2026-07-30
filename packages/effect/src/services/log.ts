import { Axiom } from "@axiomhq/js";
import { AxiomJSTransport, Logger as AxiomLogger, ConsoleTransport } from "@axiomhq/logging";
import { Logger } from "effect";
import { dev } from "#utils/index";

const createAxiom = (token: string) =>
  dev
    ? undefined
    : new Axiom({
        token,
      });

export const log = (dataset: string, token: string) =>
  new AxiomLogger({
    transports: dev
      ? [new ConsoleTransport({ prettyPrint: true })]
      : [
          new AxiomJSTransport({
            dataset,
            axiom: createAxiom(token)!,
          }),
          new ConsoleTransport({ prettyPrint: true }),
        ],
  });

const effectLog = (log: AxiomLogger) =>
  Logger.make(({ logLevel, message, context, cause, fiberId, annotations, date, spans }) => {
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
  });

export const getLoggerLayer = (log: AxiomLogger) =>
  Logger.replace(Logger.defaultLogger, effectLog(log));
