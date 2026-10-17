import type { CirclesAllSignal } from "@/components/circlesAll/types";
import type { PrefetchJob } from "@/lib/prefetch/types";
import { Array, Option } from "effect";
import { Image } from "expo-image";
import { circleBannerSource } from "@/components/circles/circleBanner";
import { avatarRung, entityImageUri } from "@/lib/apolloCdn";

export const IMAGE_PREFETCH_LIMIT = 40;

export interface AvatarPerson {
  readonly person: {
    readonly user?: {
      readonly image?: string | null;
      readonly imageTransformedAt?: number | Date | null;
    } | null;
  };
}

export interface PrefetchImageSource {
  readonly uri: string;
  readonly headers?: Record<string, string>;
}

interface HomeImageSourcesOptions {
  readonly circles: ReadonlyArray<Pick<CirclesAllSignal, "team">>;
  readonly people: ReadonlyArray<AvatarPerson>;
  readonly headers: Record<string, string>;
  readonly width: number;
}

export const homeImageSources = ({ circles, people, headers, width }: HomeImageSourcesOptions) => {
  const banners = Array.map(circles, ({ team }) =>
    circleBannerSource({
      headers,
      image: team.image,
      imageTransformedAt: team.imageTransformedAt,
      slug: team.slug,
      width,
    }),
  );
  const avatars = Array.filterMap(people, ({ person }) =>
    Option.map(
      Option.fromNullable(
        entityImageUri({
          image: person.user?.image,
          imageTransformedAt: person.user?.imageTransformedAt,
          context: "avatar",
          width: avatarRung(40),
        }),
      ),
      (uri) => ({ uri }),
    ),
  );

  return Array.take(
    Array.dedupeWith([...banners, ...avatars], (first, second) => first.uri === second.uri),
    IMAGE_PREFETCH_LIMIT,
  );
};

const noCleanup = () => {};

const prefetchBatch = (
  sources: ReadonlyArray<PrefetchImageSource>,
  headers: Record<string, string> | undefined,
) =>
  Array.isNonEmptyReadonlyArray(sources)
    ? [
        {
          cleanup: noCleanup,
          complete: Image.prefetch(
            Array.map(sources, ({ uri }) => uri),
            headers === undefined
              ? { cachePolicy: "memory-disk" }
              : { cachePolicy: "memory-disk", headers },
          ),
        },
      ]
    : [];

export const imagePrefetchJob = (sources: ReadonlyArray<PrefetchImageSource>) => {
  const [plain, authed] = Array.partition(sources, ({ headers }) => headers !== undefined);

  return {
    key: `images:${Array.map(sources, ({ uri }) => uri).join("|")}`,
    priority: "background",
    run: () => [
      ...prefetchBatch(plain, undefined),
      ...prefetchBatch(authed, Option.getOrUndefined(Array.head(authed))?.headers),
    ],
  } satisfies PrefetchJob;
};
