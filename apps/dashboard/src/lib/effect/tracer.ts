import { SentryEffectTracer } from "@sentry/effect/client";
import { Layer } from "effect";
import { dev } from "$lib/utils";

export const BrowserTracerLayer = dev ? Layer.empty : Layer.setTracer(SentryEffectTracer);
