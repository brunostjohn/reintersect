import { FileSystem } from "@effect/platform";
import { Array, Effect, Schema } from "effect";

const REDACTED = "[redacted]";

const SECRET_HEADERS = ["authorization", "cookie", "proxy-authorization", "set-cookie"];

const HarField = Schema.Struct({ name: Schema.String, value: Schema.String });

const HarMessage = Schema.Struct({
  headers: Schema.Array(HarField),
  cookies: Schema.Array(HarField),
});

const HarFile = Schema.parseJson(
  Schema.Struct({
    log: Schema.Struct({
      entries: Schema.Array(Schema.Struct({ request: HarMessage, response: HarMessage })),
    }),
  }),
);

const redactMessage = (message: typeof HarMessage.Type) => ({
  ...message,
  headers: message.headers.map((header) =>
    Array.contains(SECRET_HEADERS, header.name.toLowerCase())
      ? { ...header, value: REDACTED }
      : header,
  ),
  cookies: message.cookies.map((cookie) => ({ ...cookie, value: REDACTED })),
});

interface RedactHarOptions {
  readonly from: string;
  readonly to: string;
}

export const redactHar = Effect.fn("bench.har.redact")(function* ({ from, to }: RedactHarOptions) {
  const fs = yield* FileSystem.FileSystem;

  const har = yield* fs
    .readFileString(from)
    .pipe(Effect.flatMap((text) => Schema.decode(HarFile)(text, { onExcessProperty: "preserve" })));
  const entries = har.log.entries.map((entry) => ({
    ...entry,
    request: redactMessage(entry.request),
    response: redactMessage(entry.response),
  }));

  yield* fs.writeFileString(to, JSON.stringify({ ...har, log: { ...har.log, entries } }));
});
