import type { SharedViewer } from "./types";
import { Effect, Option } from "effect";
import { provideShared } from "$lib/server/runtime";
import { viewerSessionCookie } from "./sessionCookie";
import { shareViewerClient, VIEWER_REQUEST_TIMEOUT } from "./viewerApi";

const NO_VIEWER = Option.none<SharedViewer>();

const fetchSharedViewer = Effect.fn("shared.viewer.fetch")(
  function* (sessionCookie: string) {
    const client = yield* shareViewerClient(sessionCookie);

    const { userId, workspaceId } = yield* client
      .getShareViewer()
      .pipe(Effect.timeout(VIEWER_REQUEST_TIMEOUT));

    return Option.some<SharedViewer>({ userId, workspaceId: Option.fromNullable(workspaceId) });
  },
  Effect.catchAll((error) =>
    Effect.logDebug("The share viewer could not be resolved", { tag: error._tag }).pipe(
      Effect.as(NO_VIEWER),
    ),
  ),
);

export const resolveSharedViewer = Effect.fn("shared.viewer.resolve")(function* (
  cookieHeader: string | null,
) {
  const sessionCookie = yield* viewerSessionCookie(cookieHeader);

  return yield* Option.match(sessionCookie, {
    onNone: () => Effect.succeed(NO_VIEWER),
    onSome: fetchSharedViewer,
  });
});

export const lazySharedViewer = (cookieHeader: string | null) =>
  Effect.runSync(
    Effect.cached(Effect.suspend(() => provideShared(resolveSharedViewer(cookieHeader)))),
  );
