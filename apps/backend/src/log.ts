import { Axiom } from "@axiomhq/js";
import { AxiomJSTransport, Logger as AxiomLogger, ConsoleTransport } from "@axiomhq/logging";
import * as OtelApi from "@opentelemetry/api";
import { makeAxiomEffectLogger, makeSafeStructuredLogger } from "@reintersect/effect/utils";
import { Logger } from "effect";
import { env } from "#env";

const isLocalTelemetry = !!(
  process.env.VITEST ||
  process.env.IN_PLAYWRIGHT ||
  process.env.APP_STAGE === "local-dev"
);

const axiomLog = new AxiomLogger({
  transports: isLocalTelemetry
    ? [new ConsoleTransport({ prettyPrint: true })]
    : [
        new AxiomJSTransport({
          dataset: env.AXIOM_DATASET,
          axiom: new Axiom({ token: env.AXIOM_TOKEN }),
        }),
        new ConsoleTransport({
          prettyPrint: true,
        }),
      ],
});

export const log = makeSafeStructuredLogger(axiomLog, () => {
  const spanContext = OtelApi.trace.getActiveSpan()?.spanContext();

  return spanContext ? { span_id: spanContext.spanId, trace_id: spanContext.traceId } : {};
});

export const LoggerLayer = Logger.replace(Logger.defaultLogger, makeAxiomEffectLogger(log));
