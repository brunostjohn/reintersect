import type { Telemetry } from "bullmq";
import * as OtelApi from "@opentelemetry/api";
import { BullMQOTelSpan, BullMQOtel } from "bullmq-otel";

class DetachedWorkerStartupSpan extends BullMQOTelSpan {
  override setSpanOnContext() {
    return OtelApi.ROOT_CONTEXT;
  }
}

export const createWorkerTelemetry = (tracerName: string) => {
  const telemetry = new BullMQOtel(tracerName);
  const tracer = OtelApi.trace.getTracer(tracerName);

  return {
    contextManager: telemetry.contextManager,
    tracer: {
      startSpan(name, options, context) {
        if (name.startsWith("startStalledCheckTimer ")) {
          return new DetachedWorkerStartupSpan(
            tracer.startSpan(name, options, OtelApi.ROOT_CONTEXT),
          );
        }

        return telemetry.tracer.startSpan(name, options, context);
      },
    },
  } satisfies Telemetry<OtelApi.Context>;
};
