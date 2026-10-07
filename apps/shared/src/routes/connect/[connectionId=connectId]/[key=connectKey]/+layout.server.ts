import type { LayoutServerLoad } from "./$types";
import { Option } from "effect";
import { readViewerCookie } from "$lib/server/connectViewer";

export const load: LayoutServerLoad = ({ cookies, params }) => ({
  viewerSession: Option.getOrNull(
    Option.map(readViewerCookie(cookies, params.connectionId), ({ displayName, provider }) => ({
      displayName,
      provider,
    })),
  ),
});
