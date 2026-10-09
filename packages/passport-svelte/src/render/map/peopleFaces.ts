import type { LoadedImage } from "#render/types.ts";
import type { ScenePerson } from "#types.ts";
import type { PaintSurfaceFactory } from "./types";
import { avatarSource } from "./avatar";
import { coverImage, loadFaceImage } from "./face";
import { facehashImage } from "./facehashImage";

const PERSON_FACE_PX = 96;

interface PeopleFacesSlot {
  destroyed: boolean;
}

interface PeopleFacesOptions {
  readonly people: readonly ScenePerson[];
  readonly onReady: () => void;
  readonly createSurface: PaintSurfaceFactory;
  readonly loadImage?: typeof loadFaceImage;
  readonly loadFacehash?: typeof facehashImage;
}

export const createPeopleFaces = ({
  people,
  onReady,
  createSurface,
  loadImage = loadFaceImage,
  loadFacehash = facehashImage,
}: PeopleFacesOptions) => {
  const images = new Map<string, CanvasImageSource>();
  const slot: PeopleFacesSlot = { destroyed: false };

  const settle = (memberId: string, loaded: LoadedImage) => {
    if (slot.destroyed) return;

    const surface = createSurface(PERSON_FACE_PX, PERSON_FACE_PX);

    if (surface === null) return;

    coverImage({ ctx: surface.ctx, loaded, size: PERSON_FACE_PX });
    images.set(memberId, surface.canvas);
    onReady();
  };

  for (const { memberId, name, avatar } of people) {
    const settleFacehash = () =>
      loadFacehash(memberId, name).then(
        (loaded) => settle(memberId, loaded),
        () => undefined,
      );

    if (avatar === null) {
      void settleFacehash();
      continue;
    }

    const url = avatarSource(avatar, PERSON_FACE_PX);

    void loadImage(url, true).then(
      (loaded) => settle(memberId, loaded),
      () => loadImage(url, false).then((loaded) => settle(memberId, loaded), settleFacehash),
    );
  }

  return {
    image: (memberId: string) => images.get(memberId) ?? null,
    destroy: () => {
      slot.destroyed = true;
      images.clear();
    },
  };
};
