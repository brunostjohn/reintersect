import { Array, Cause, Context, FiberRef, FiberRefs, Logger, Option, Tracer } from "effect";

export interface AxiomStructuredLogger {
  readonly debug: (message: string, fields?: Record<string, unknown>) => unknown;
  readonly error: (message: string, fields?: Record<string, unknown>) => unknown;
  readonly info: (message: string, fields?: Record<string, unknown>) => unknown;
  readonly warn: (message: string, fields?: Record<string, unknown>) => unknown;
}

type CurrentTraceFields = () => Readonly<{ span_id?: string; trace_id?: string }>;

const MAX_ARRAY_ITEMS = 20;
const MAX_DEPTH = 4;
const MAX_STRING_LENGTH = 512;

const SENSITIVE_KEY =
  /authorization|cookie|secret|password|api.?key|access.?token|refresh.?token|document|prompt|payload|content|body|input|output|email|otp|url|link|(^|[._-])user([._-]|$)/i;

const redactString = (value: unknown) => {
  try {
    const text = typeof value === "string" ? value : String(value);
    const redacted = text
      .replace(/Bearer\s+\S+/gi, "Bearer [Redacted]")
      .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[Redacted email]")
      .replace(/https?:\/\/\S+/gi, "[Redacted URL]")
      .replace(/\b\d{6}\b/g, "[Redacted code]");

    return redacted.slice(0, MAX_STRING_LENGTH) + (redacted.length > MAX_STRING_LENGTH ? "…" : "");
  } catch {
    return "[Unserializable]";
  }
};

export const sanitizeTelemetryValue = (value: unknown, key = "", depth = 0): unknown => {
  try {
    if (SENSITIVE_KEY.test(key)) return "[Redacted]";
    if (depth >= MAX_DEPTH) return "[Truncated]";
    if (typeof value === "string") return redactString(value);
    if (typeof value === "number" || typeof value === "boolean" || value === null) return value;
    if (typeof value === "bigint") return value.toString();
    if (value instanceof Date) return value.toISOString();
    if (value instanceof Error) {
      return {
        error_message: redactString(value.message),
        error_name: value.name,
      };
    }
    if (Array.isArray(value)) {
      return value
        .slice(0, MAX_ARRAY_ITEMS)
        .map((item) => sanitizeTelemetryValue(item, key, depth + 1));
    }
    if (typeof value === "object" && value !== null) {
      return Object.fromEntries(
        Object.entries(value).map(([entryKey, entryValue]) => [
          entryKey,
          sanitizeTelemetryValue(entryValue, entryKey, depth + 1),
        ]),
      );
    }

    return `[${typeof value}]`;
  } catch {
    return "[Unserializable]";
  }
};

const sanitizeFields = (fields?: Record<string, unknown>) => {
  const sanitized = sanitizeTelemetryValue(fields ?? {});

  return typeof sanitized === "object" && sanitized !== null && !Array.isArray(sanitized)
    ? sanitized
    : {};
};

export const makeSafeStructuredLogger = (
  axiom: AxiomStructuredLogger,
  currentTraceFields: CurrentTraceFields = () => ({}),
): AxiomStructuredLogger => {
  const write =
    (level: keyof AxiomStructuredLogger) => (message: string, fields?: Record<string, unknown>) =>
      axiom[level](redactString(message), {
        ...sanitizeFields(fields),
        ...currentTraceFields(),
      });

  return {
    debug: write("debug"),
    error: write("error"),
    info: write("info"),
    warn: write("warn"),
  };
};

const traceFields = (context: FiberRefs.FiberRefs) =>
  Option.match(
    Context.getOption(FiberRefs.getOrDefault(context, FiberRef.currentContext), Tracer.ParentSpan),
    {
      onNone: () => ({}),
      onSome: ({ spanId, traceId }) => ({ span_id: spanId, trace_id: traceId }),
    },
  );

const causeFields = (cause: Cause.Cause<unknown>) =>
  Option.match(Cause.failureOption(cause), {
    onNone: () => ({}),
    onSome: (failure) => {
      if (failure instanceof Error) {
        return {
          error_message: redactString(failure.message),
          error_name: failure.name,
        };
      }
      if (typeof failure === "object" && failure !== null && "_tag" in failure) {
        return { error_tag: String(failure._tag) };
      }
      return { error_type: typeof failure };
    },
  });

const messageFields = (message: unknown) => {
  const messages = Array.ensure(message);
  const textIndex = Array.findLastIndex(messages, (item) => typeof item === "string").pipe(
    Option.getOrElse(() => -1),
  );
  const text = textIndex === -1 ? "Effect log" : String(messages[textIndex]);
  const details = messages.filter((_, index) => index !== textIndex);
  const sanitizedDetails = sanitizeTelemetryValue(details.length === 1 ? details[0] : details);
  const fields =
    typeof sanitizedDetails === "object" &&
    sanitizedDetails !== null &&
    !Array.isArray(sanitizedDetails)
      ? sanitizedDetails
      : { details: sanitizedDetails };

  return {
    fields: details.length === 0 ? {} : fields,
    text: redactString(text),
  };
};

export const makeAxiomEffectLogger = (axiom: AxiomStructuredLogger) =>
  Logger.make(({ annotations, cause, context, logLevel, message }) => {
    const rendered = messageFields(message);
    const fields = {
      ...rendered.fields,
      ...causeFields(cause),
      ...traceFields(context),
      attributes: sanitizeTelemetryValue(Object.fromEntries(annotations)),
    };

    switch (logLevel.label) {
      case "ALL":
      case "TRACE":
      case "DEBUG": {
        axiom.debug(rendered.text, fields);
        break;
      }
      case "INFO": {
        axiom.info(rendered.text, fields);
        break;
      }
      case "WARN": {
        axiom.warn(rendered.text, fields);
        break;
      }
      case "ERROR": {
        axiom.error(rendered.text, fields);
        break;
      }
      case "FATAL": {
        axiom.error(rendered.text, { ...fields, fatal: true });
        break;
      }
      case "OFF": {
        break;
      }
    }
  });
