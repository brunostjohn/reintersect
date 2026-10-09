import type { ViewerCall, ViewerCallMember, ViewerSurface } from "./viewerCallWire";
import { Match, Option, pipe } from "effect";
import { readRecapPermalink, recapPermalinkUrl } from "$lib/recapPermalink";

const isMember = (answer: ViewerCall): answer is ViewerCallMember => answer.member;

export interface WorkspaceBannerViewOptions {
  readonly surface: ViewerSurface;
  readonly answer: ViewerCall | undefined;
  readonly pageUrl: URL;
}

export const workspaceBannerView = ({ surface, answer, pageUrl }: WorkspaceBannerViewOptions) =>
  pipe(
    Option.fromNullable(answer),
    Option.filter(isMember),
    Option.map(({ url, circle, workspace }) => ({
      href: Match.value(surface).pipe(
        Match.when("recap", () =>
          recapPermalinkUrl(new URL(url), readRecapPermalink(pageUrl)).toString(),
        ),
        Match.whenOr("rsvp", "link", () => url),
        Match.exhaustive,
      ),
      circle,
      workspace,
    })),
  );
