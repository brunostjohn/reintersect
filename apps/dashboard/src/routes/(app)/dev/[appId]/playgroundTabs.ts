import { Option, Schema } from "effect";

export const PLAYGROUND_TAB_PARAM = "tab";

const PlaygroundTabSchema = Schema.Literal("blocks", "references");

export type PlaygroundTab = typeof PlaygroundTabSchema.Type;

export const playgroundTabOf = (value: string | undefined) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(PlaygroundTabSchema)(value));

export const withPlaygroundTab = (url: URL, tab: PlaygroundTab) => {
  const next = new URL(url);

  if (tab === "references") next.searchParams.set(PLAYGROUND_TAB_PARAM, tab);
  else next.searchParams.delete(PLAYGROUND_TAB_PARAM);
  next.hash = "";

  return next;
};
