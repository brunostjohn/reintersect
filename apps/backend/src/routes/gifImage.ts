import { FetchHttpClient, HttpClient, HttpClientError } from "@effect/platform";
import { Effect, Stream } from "effect";

const GIF_PAGE_MAX_LENGTH = 1024 * 1024;

const providerPage = (input: string) => {
  const url = URL.parse(input);

  if (!(url && ["http:", "https:"].includes(url.protocol))) return null;
  if (url.username || url.password || url.port) return null;

  const host = url.hostname.replace(/^www\./, "");
  const validPath =
    (host === "tenor.com" &&
      (/^\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?view\/[\w-]+\/?$/.test(url.pathname) ||
        /^\/[a-zA-Z0-9]{4,}(?:\.gif)?\/?$/.test(url.pathname))) ||
    (host === "klipy.com" && /^\/gifs\/[\w-]+\/?$/.test(url.pathname));

  return validPath ? new URL(url.pathname, `https://${host}`) : null;
};

const animatedMedia = (input: string, provider: string) => {
  const url = URL.parse(input.replace(/&amp;/gi, "&"));

  if (url?.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (!/\.(?:gif|webp)$/i.test(url.pathname)) return null;

  const allowedHost =
    (provider === "tenor.com" && /^(?:media\d*|c)\.tenor\.com$/.test(url.hostname)) ||
    (provider === "klipy.com" && /^(?:media|static)\d*\.klipy\.com$/.test(url.hostname));

  return allowedHost ? url.href : null;
};

const metadataImage = (html: string, provider: string) => {
  const images = Array.from(html.matchAll(/<meta\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi))
    .map(([tag]) =>
      Object.fromEntries(
        Array.from(tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)).map(
          ([, name, doubleQuoted, singleQuoted, bare]) => [
            name?.toLowerCase(),
            doubleQuoted ?? singleQuoted ?? bare,
          ],
        ),
      ),
    )
    .filter((attributes) =>
      ["og:image", "og:image:url", "twitter:image", "twitter:image:src"].includes(
        attributes.property ?? attributes.name,
      ),
    )
    .map((attributes) => animatedMedia(attributes.content ?? "", provider))
    .filter((src) => src !== null);

  return (
    images.find((src) => new URL(src).pathname.toLowerCase().endsWith(".gif")) ?? images[0] ?? null
  );
};

export const resolveGifImage = Effect.fn("asset.resolveGifImage")(
  function* (input: string) {
    const client = yield* HttpClient.HttpClient;

    const page = providerPage(input);

    if (!page) return null;

    const fetchPage = (url: URL) =>
      HttpClient.withScope(client)
        .get(url.href, {
          headers: {
            accept: "text/html",
            "user-agent":
              "ReintersectBot/1.0 (+https://reintersect.com; compatible; Discordbot/2.0)",
          },
        })
        .pipe(Effect.provideService(FetchHttpClient.RequestInit, { redirect: "manual" }));

    const initial = yield* fetchPage(page);
    const redirectUrl = URL.parse(initial.headers.location ?? "", page);
    const redirect = redirectUrl ? providerPage(redirectUrl.href) : null;
    const response = yield* Effect.if(
      initial.status >= 300 && initial.status < 400 && redirect?.hostname === page.hostname,
      {
        onTrue: () => fetchPage(redirect ?? page),
        onFalse: () => Effect.succeed(initial),
      },
    );

    if (response.status !== 200) return null;
    if (!response.headers["content-type"]?.toLowerCase().startsWith("text/html")) return null;

    const html = yield* response.stream.pipe(
      Stream.decodeText(),
      Stream.runFoldEffect("", (body, chunk) =>
        body.length + chunk.length > GIF_PAGE_MAX_LENGTH
          ? Effect.fail(
              new HttpClientError.ResponseError({
                request: response.request,
                response,
                reason: "Decode",
                description: "GIF page exceeds the size limit",
              }),
            )
          : Effect.succeed(body + chunk),
      ),
    );

    return metadataImage(html, page.hostname);
  },
  Effect.scoped,
  Effect.timeout("3 seconds"),
  Effect.catchTags({
    RequestError: () => Effect.succeed(null),
    ResponseError: () => Effect.succeed(null),
    TimeoutException: () => Effect.succeed(null),
  }),
);
