import { Array, Duration, Option } from "effect";

export const CONNECTED_WELCOME_PARAM = "connected";

export const CONVERTED_CIRCLE_WAIT = Duration.seconds(8);

interface ConvertedCircleCandidate {
  readonly slug: string;
  readonly connectPeer?: { readonly role: string; readonly kind: string } | undefined;
}

export const convertedCircleSlug = (circles: ReadonlyArray<ConvertedCircleCandidate>) =>
  Array.findLast(
    circles,
    ({ connectPeer }) => connectPeer?.role === "peer" && connectPeer.kind === "reintersect",
  ).pipe(Option.map(({ slug }) => slug));

export const withConnectedWelcome = (circlePath: string) =>
  `${circlePath}?${new URLSearchParams({ [CONNECTED_WELCOME_PARAM]: "1" })}`;

export const hasConnectedWelcome = (url: URL) =>
  url.searchParams.get(CONNECTED_WELCOME_PARAM) === "1";

export const withoutConnectedWelcome = (url: URL) => {
  const next = new URL(url);
  next.searchParams.delete(CONNECTED_WELCOME_PARAM);

  return next;
};
