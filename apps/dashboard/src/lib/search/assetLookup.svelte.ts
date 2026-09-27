import type { Hit } from "meilisearch";
import type { AuthContext } from "$lib/components/authGuard/types";
import type { CircleRef } from "./hitAdapters";
import type { FileSearchResult } from "./types";
import { Array, Option } from "effect";
import { resource } from "runed";
import { hitsToResults } from "./hitAdapters";
import { getMeilisearchClient } from "./meiliClient";

const ASSET_ID_PATTERN = /^[A-Za-z0-9_-]+$/u;

const ASSET_LOOKUP_FIELDS = [
  "id",
  "kind",
  "fileName",
  "mimeType",
  "source",
  "teamId",
  "postId",
  "commentId",
  "commentParentId",
  "conversationId",
];

interface LookupCircle extends CircleRef {
  id: string;
}

export interface AssetLookupOptions {
  auth: () => Pick<AuthContext, "meilisearchToken" | "userId"> | undefined;
  assetId: () => string | undefined;
  enabled: () => boolean;
  circles: () => readonly LookupCircle[];
}

export interface AssetLookupResult {
  assetId: string;
  file?: FileSearchResult;
}

interface SearchAssetOptions {
  token: string;
  userId: string;
  assetId: string;
  signal: AbortSignal;
}

const searchAsset = ({ token, userId, assetId, signal }: SearchAssetOptions) =>
  getMeilisearchClient(token)
    .multiSearch(
      {
        federation: { limit: 1 },
        queries: [
          {
            indexUid: "assets",
            q: "",
            filter: `id = "${assetId}"`,
            attributesToRetrieve: ASSET_LOOKUP_FIELDS,
          },
        ],
      },
      { headers: { "X-MS-USER-ID": userId }, signal },
    )
    .then((response): Hit[] => response.hits);

export const useAssetLookup = (options: AssetLookupOptions) =>
  resource(
    [
      options.assetId,
      options.enabled,
      () => options.auth()?.meilisearchToken,
      () => options.auth()?.userId,
    ],
    async (
      [assetId, enabled, token, userId],
      _previous,
      { signal },
    ): Promise<AssetLookupResult | undefined> => {
      if (!(enabled && assetId)) return;
      if (!(token && userId && ASSET_ID_PATTERN.test(assetId))) return { assetId };

      const hits = await searchAsset({ token, userId, assetId, signal });
      const circles = new Map(options.circles().map((circle) => [circle.id, circle]));
      const file = Array.findFirst(
        hitsToResults({ hits, circles }),
        (result): result is FileSearchResult => result.kind === "file" && result.id === assetId,
      );

      return { assetId, file: Option.getOrUndefined(file) };
    },
  );
