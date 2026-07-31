import * as OtelApi from "@opentelemetry/api";

export const runInRootTraceContext = <A>(evaluate: () => A): A =>
  OtelApi.context.with(OtelApi.ROOT_CONTEXT, evaluate);
