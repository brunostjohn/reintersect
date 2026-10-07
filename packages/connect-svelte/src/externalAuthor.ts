import type { ActorExternalOrigin } from "@reintersect/effect/clientUtils";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

export const externalAuthorSubtitle = ({ workspaceName, peerKind }: ActorExternalOrigin) =>
  Match.value(peerKind).pipe(
    Match.when("slack", () => m.connect_authors_subtitle_slack({ workspace: workspaceName })),
    Match.when("discord", () => m.connect_authors_subtitle_discord({ workspace: workspaceName })),
    Match.when("reintersect", () =>
      m.connect_authors_subtitle_reintersect({ workspace: workspaceName }),
    ),
    Match.exhaustive,
  );
