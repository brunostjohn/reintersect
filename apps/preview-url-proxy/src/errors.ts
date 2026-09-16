import { Schema } from "effect";

export class PreviewControlUnavailable extends Schema.TaggedError<PreviewControlUnavailable>()(
  "PreviewControlUnavailable",
  {},
) {}

export class PreviewUpstreamUnavailable extends Schema.TaggedError<PreviewUpstreamUnavailable>()(
  "PreviewUpstreamUnavailable",
  {},
) {}

export class PreviewStreamClosed extends Schema.TaggedError<PreviewStreamClosed>()(
  "PreviewStreamClosed",
  {},
) {}
