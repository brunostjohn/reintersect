import { Array, Option } from "effect";

export const CHARSET_SNIFF_BYTES = 1024;
export const DEFAULT_CHARSET = "utf-8";

const UTF_16_PREFIX = "utf-16";
const META_CHARSET_PATTERN = /<meta\s[^>]*?charset\s*=\s*["']?\s*([\w.:-]+)/i;

const supportedLabel = (label: string) =>
  Option.liftThrowable((candidate: string) => new TextDecoder(candidate).encoding)(label.trim());

const headerCharset = (contentType: string) =>
  Array.findFirst(contentType.split(";").slice(1), (parameter) => {
    const [name, value] = parameter.split("=");

    return name?.trim().toLowerCase() === "charset"
      ? Option.fromNullable(value).pipe(Option.map((raw) => raw.trim().replace(/^"|"$/g, "")))
      : Option.none<string>();
  });

const metaCharset = (bytes: Uint8Array) => {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, CHARSET_SNIFF_BYTES));

  return Option.fromNullable(META_CHARSET_PATTERN.exec(head)?.[1]).pipe(
    Option.flatMap(supportedLabel),
    Option.filter((encoding) => !encoding.startsWith(UTF_16_PREFIX)),
  );
};

export const sniffCharset = (bytes: Uint8Array, contentTypeHeader: string) =>
  headerCharset(contentTypeHeader).pipe(
    Option.flatMap(supportedLabel),
    Option.orElse(() => metaCharset(bytes)),
    Option.getOrElse(() => DEFAULT_CHARSET),
  );

export const decodeHtml = (bytes: Uint8Array, contentTypeHeader: string) =>
  new TextDecoder(sniffCharset(bytes, contentTypeHeader)).decode(bytes);
