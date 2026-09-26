import { Option, Schema } from "effect";

export const LINK_URL_MAX_LENGTH = 2048;

export const LINK_URL_PROTOCOLS: ReadonlyArray<string> = ["http:", "https:"];

const toUrl = Option.liftThrowable((value: string) => new URL(value));

export const parseLinkUrl = (input: string) =>
  Option.liftPredicate(input, (value: string) => value.length <= LINK_URL_MAX_LENGTH).pipe(
    Option.flatMap(toUrl),
    Option.filter(
      (url) =>
        LINK_URL_PROTOCOLS.includes(url.protocol) && url.username === "" && url.password === "",
    ),
  );

export const LinkUrlSchema = Schema.String.pipe(
  Schema.filter((value) => Option.isSome(parseLinkUrl(value)), {
    identifier: "LinkUrl",
    description: `An http or https URL without userinfo, at most ${LINK_URL_MAX_LENGTH} characters`,
  }),
);
export type LinkUrl = Schema.Schema.Type<typeof LinkUrlSchema>;
