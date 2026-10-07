import type { ResponseLike } from "@discordjs/rest";
import type {
  DiscordEmulatorAuth,
  DiscordEmulatorReply,
  EmulatedDiscordRequest,
  EmulatedDiscordRequestInit,
  EmulatedDiscordUpload,
} from "#testFixtures/discordEmulator/types";
import { Array, Either, Encoding, Match, Option, pipe, Record, Schema } from "effect";

interface ParsedBody {
  readonly body: unknown;
  readonly uploads: ReadonlyArray<EmulatedDiscordUpload>;
}

const API_PATH = /^\/api(?:\/v\d+)?/;

const PAYLOAD_FIELD = "payload_json";

const NO_AUTH: DiscordEmulatorAuth = { scheme: "none", credential: "" };

const HeaderRecord = Schema.Record({ key: Schema.String, value: Schema.String });

const CredentialScheme = Schema.Literal("Bot", "Bearer", "Basic");

const UploadedFile = Schema.instanceOf(File);

const parseJson = (text: string) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(Schema.parseJson())(text));

const parseAuth = (headers: unknown) =>
  pipe(
    Schema.decodeUnknownOption(HeaderRecord)(headers),
    Option.flatMap((record) =>
      Array.findFirst(Record.toEntries(record), ([name]) => name.toLowerCase() === "authorization"),
    ),
    Option.flatMap(([, header]) => {
      const [scheme, ...rest] = header.split(" ");
      const credential = rest.join(" ");

      return Option.map(
        Schema.decodeUnknownOption(CredentialScheme)(scheme),
        (known): DiscordEmulatorAuth => ({
          scheme: known,
          credential:
            known === "Basic"
              ? Either.getOrElse(Encoding.decodeBase64String(credential), () => "")
              : credential,
        }),
      );
    }),
    Option.getOrElse(() => NO_AUTH),
  );

const parseForm = (form: FormData): ParsedBody => ({
  body: pipe(
    Option.fromNullable(form.get(PAYLOAD_FIELD)),
    Option.flatMap(Schema.decodeUnknownOption(Schema.String)),
    Option.map(parseJson),
    Option.getOrUndefined,
  ),
  uploads: Array.filterMap([...form.values()], (value) =>
    Option.map(Schema.decodeUnknownOption(UploadedFile)(value), ({ name, type, size }) => ({
      filename: name,
      contentType: Option.liftPredicate(type, (contentType) => contentType !== ""),
      size,
    })),
  ),
});

const parseBody = (body: unknown) =>
  Match.value(body).pipe(
    Match.when(Match.string, (text): ParsedBody => ({ body: parseJson(text), uploads: [] })),
    Match.when(
      Match.instanceOf(URLSearchParams),
      (form): ParsedBody => ({ body: Object.fromEntries(form), uploads: [] }),
    ),
    Match.when(Match.instanceOf(FormData), parseForm),
    Match.orElse((): ParsedBody => ({ body: undefined, uploads: [] })),
  );

export const parseRequest = (
  url: string,
  init: EmulatedDiscordRequestInit,
): EmulatedDiscordRequest => {
  const { pathname, searchParams } = new URL(url);

  return {
    method: (init.method ?? "GET").toUpperCase(),
    path: pathname.replace(API_PATH, ""),
    query: Object.fromEntries(searchParams),
    auth: parseAuth(init.headers),
    ...parseBody(init.body),
  };
};

export const toResponse = ({ status, body, headers = {} }: DiscordEmulatorReply) => {
  const response = new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
  });

  return {
    body: null,
    bodyUsed: false,
    headers: response.headers,
    ok: response.ok,
    status: response.status,
    statusText: response.statusText,
    arrayBuffer: () => response.arrayBuffer(),
    json: () => response.json(),
    text: () => response.text(),
  } satisfies ResponseLike;
};
