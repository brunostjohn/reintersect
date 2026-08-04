import { Axiom } from "@axiomhq/js";
import { AxiomJSTransport, Logger as AxiomLogger, ConsoleTransport } from "@axiomhq/logging";
import * as OtelApi from "@opentelemetry/api";
import { makeSafeStructuredLogger } from "@reintersect/effect/utils";
import { env } from "#env";
import { IS_DEPLOYED_ENVIRONMENT } from "#instrumentEnvironment";

const axiomLog = new AxiomLogger({
  transports: IS_DEPLOYED_ENVIRONMENT
    ? [
        new AxiomJSTransport({
          dataset: env.AXIOM_DATASET,
          axiom: new Axiom({ token: env.AXIOM_TOKEN }),
        }),
        new ConsoleTransport({
          prettyPrint: false,
        }),
      ]
    : [new ConsoleTransport({ prettyPrint: true })],
});

export const log = makeSafeStructuredLogger(axiomLog, () => {
  const spanContext = OtelApi.trace.getActiveSpan()?.spanContext();

  return spanContext ? { span_id: spanContext.spanId, trace_id: spanContext.traceId } : {};
});
