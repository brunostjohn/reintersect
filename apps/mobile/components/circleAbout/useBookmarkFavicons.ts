import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Option } from "effect";
import { API_URL } from "@/lib/constants";
import { bookmarkWebRef, bookmarkWebRefs, faviconsByRef, faviconUri } from "./bookmarkFavicons";

interface FaviconRow {
  readonly href: string | null;
}

export const useBookmarkFavicons = (rows: ReadonlyArray<FaviconRow>) => {
  const externalRefs = bookmarkWebRefs(rows.map((row) => row.href));
  const [resources] = useQuery(
    externalRefs.length > 0 && queries.connectorResources.byRefs({ provider: "Web", externalRefs }),
  );
  const favicons = faviconsByRef(resources ?? []);

  return (href: string | null) =>
    Option.fromNullable(href).pipe(
      Option.flatMap(bookmarkWebRef),
      Option.flatMap((ref) => Option.fromNullable(favicons.get(ref))),
      Option.map((favicon) => faviconUri({ apiUrl: API_URL, favicon })),
      Option.getOrNull,
    );
};
