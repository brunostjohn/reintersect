import type { TTL } from "@reintersect/database/zero";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { getHostedCircleFeedPageQuery, queries } from "@reintersect/zero";
import { Array } from "effect";
import { Image } from "expo-image";
import { useEffect } from "react";
import { useWindowDimensions } from "react-native";
import { circleBannerSource } from "@/components/circles/circleBanner";
import { ZERO_LIST_PAGE_SIZE } from "@/components/zero/ZeroList";
import { DM_BASE_PAGE_SIZE } from "@/hooks/dm/usePaginatedMessages";
import { useAuthHeaders } from "@/hooks/useAuthHeaders";
import { useMe } from "@/hooks/useMe";

const PRELOAD_TTL: TTL = "10m";

const KEY_SEPARATOR = "\u0000";

interface PreloadHandle {
  cleanup: () => void;
}

const cleanupAll = (handles: readonly PreloadHandle[]) => () => {
  for (const { cleanup } of handles) cleanup();
};

const useZeroPreloads = () => {
  const z = useZero();
  const { width } = useWindowDimensions();

  const { isAdminOrOwner } = useMe();
  const authHeaders = useAuthHeaders();
  const [circles] = useQuery(queries.circles.myCircles());
  const [people] = useQuery(queries.people.myPeople());

  const circleSlugsKey = (circles ?? [])
    .flatMap(({ team }) => (team ? [`${team.id}:${team.slug}`] : []))
    .join(KEY_SEPARATOR);

  const personIdsKey = (people ?? []).map(({ id }) => id).join(KEY_SEPARATOR);

  const [publicBanners, privateBanners] = Array.partition(
    (circles ?? []).flatMap(({ team }) =>
      team
        ? [
            circleBannerSource({
              headers: authHeaders,
              image: team.image,
              imageTransformedAt: team.imageTransformedAt,
              slug: team.slug,
              width,
            }),
          ]
        : [],
    ),
    ({ headers }) => headers !== undefined,
  );
  const privateBannersKey = privateBanners.map(({ uri }) => uri).join(KEY_SEPARATOR);
  const publicBannersKey = publicBanners.map(({ uri }) => uri).join(KEY_SEPARATOR);

  useEffect(() => {
    if (!isAdminOrOwner) return;

    const { cleanup } = z.preload(queries.orgs.pendingInvitations({ search: undefined }), {
      ttl: PRELOAD_TTL,
    });
    return cleanup;
  }, [isAdminOrOwner, z]);

  useEffect(() => {
    if (!circleSlugsKey) return;

    return cleanupAll(
      circleSlugsKey.split(KEY_SEPARATOR).flatMap((entry) => {
        const [teamId, slug] = entry.split(":");
        if (!(teamId && slug)) return [];
        return [
          z.preload(queries.circles.thisCircle({ circleSlug: slug }), { ttl: PRELOAD_TTL }),
          z.preload(queries.circles.meMember({ teamSlug: slug }), { ttl: PRELOAD_TTL }),
          z.preload(
            getHostedCircleFeedPageQuery({
              teamId,
              dir: "backward",
              limit: ZERO_LIST_PAGE_SIZE,
              start: null,
            }),
            { ttl: PRELOAD_TTL },
          ),
        ];
      }),
    );
  }, [circleSlugsKey, z]);

  useEffect(() => {
    if (!privateBannersKey) return;
    void Image.prefetch(privateBannersKey.split(KEY_SEPARATOR), {
      cachePolicy: "memory-disk",
      headers: authHeaders,
    });
  }, [authHeaders, privateBannersKey]);

  useEffect(() => {
    if (!publicBannersKey) return;
    void Image.prefetch(publicBannersKey.split(KEY_SEPARATOR), { cachePolicy: "memory-disk" });
  }, [publicBannersKey]);

  useEffect(() => {
    if (!personIdsKey) return;

    return cleanupAll(
      personIdsKey.split(KEY_SEPARATOR).flatMap((memberId) => [
        z.preload(queries.people.person({ memberId }), { ttl: PRELOAD_TTL }),
        z.preload(
          queries.people.messagesPaginated({
            personId: memberId,
            dir: "backward",
            limit: DM_BASE_PAGE_SIZE,
          }),
          { ttl: PRELOAD_TTL },
        ),
      ]),
    );
  }, [personIdsKey, z]);
};

export const ZeroPreloads = () => {
  useZeroPreloads();
  return null;
};
