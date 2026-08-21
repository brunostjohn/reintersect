import type { RequestOptions } from "node:http";
import { Resource, Tracer } from "@effect/opentelemetry";
import * as OtelApi from "@opentelemetry/api";
import { resources } from "@opentelemetry/sdk-node";
import {
  NodeTracerProvider,
  type Sampler,
  type SpanProcessor,
} from "@opentelemetry/sdk-trace-node";
import { Effect, Layer } from "effect";

interface GlobalNodeTelemetryOptions {
  readonly sampler?: Sampler;
  readonly serviceName: string;
  readonly spanProcessors: ReadonlyArray<SpanProcessor>;
}

const isTelemetryExporterHost = (value: string | null | undefined) => {
  const hostname = value?.replace(/:\d+$/, "");
  return (
    hostname === "api.axiom.co" || hostname === "sentry.io" || hostname?.endsWith(".sentry.io")
  );
};

export const isTelemetryExporterRequest = ({ hostname, host }: RequestOptions) =>
  Boolean(isTelemetryExporterHost(hostname) || isTelemetryExporterHost(host));

export const localOtlpTraceExporterOptions = () =>
  process.env.STACK_OTLP_HTTP_PORT
    ? { url: `http://127.0.0.1:${process.env.STACK_OTLP_HTTP_PORT}/v1/traces` }
    : {};

export const makeGlobalNodeTelemetryLayer = ({
  sampler,
  serviceName,
  spanProcessors,
}: GlobalNodeTelemetryOptions) => {
  const provider = new NodeTracerProvider({
    resource: resources.resourceFromAttributes(Resource.configToAttributes({ serviceName })),
    ...(sampler ? { sampler } : {}),
    spanProcessors: [...spanProcessors],
  });

  if (!(OtelApi.trace.setGlobalTracerProvider(provider) || process.env.VITEST)) {
    throw new Error(`OpenTelemetry tracer provider was already registered for ${serviceName}`);
  }

  const tracer = Tracer.layerGlobal.pipe(Layer.provideMerge(Resource.layer({ serviceName })));
  const lifecycle = Layer.scopedDiscard(
    Effect.addFinalizer(() =>
      Effect.promise(async () => {
        try {
          await provider.forceFlush();
        } finally {
          await provider.shutdown();
        }
      }).pipe(Effect.ignoreLogged, Effect.interruptible, Effect.timeoutOption(3000)),
    ),
  );

  return Layer.merge(tracer, lifecycle);
};
