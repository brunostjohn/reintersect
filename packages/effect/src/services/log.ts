import { Axiom } from "@axiomhq/js";
import { AxiomJSTransport, Logger as AxiomLogger, ConsoleTransport } from "@axiomhq/logging";
import { Logger } from "effect";
import {
  type AxiomStructuredLogger,
  makeAxiomEffectLogger,
  makeSafeStructuredLogger,
} from "#utils/axiomEffectLogger";

const isLocalTelemetry = !!(
  process.env.VITEST ||
  process.env.IN_PLAYWRIGHT ||
  process.env.APP_STAGE === "local-dev"
);

export const log = (
  dataset: string,
  token: string,
  currentTraceFields?: () => Readonly<{ span_id?: string; trace_id?: string }>,
) =>
  makeSafeStructuredLogger(
    new AxiomLogger({
      transports: isLocalTelemetry
        ? [new ConsoleTransport({ prettyPrint: true })]
        : [
            new AxiomJSTransport({
              dataset,
              axiom: new Axiom({ token }),
            }),
            new ConsoleTransport({ prettyPrint: true }),
          ],
    }),
    currentTraceFields,
  );

export const getLoggerLayer = (log: AxiomStructuredLogger) =>
  Logger.replace(Logger.defaultLogger, makeAxiomEffectLogger(log));
