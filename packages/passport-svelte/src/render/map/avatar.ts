import type { SceneAvatar } from "#types.ts";
import { Array, Option, Order, pipe } from "effect";

export const AVATAR_GREY = "#808080";

export const AVATAR_PAPER = "#ffffff";

const SRCSET_CANDIDATE = /^(\S+)\s+(\d+)w$/;

interface SrcsetCandidate {
  readonly url: string;
  readonly width: number;
}

const BY_WIDTH = Order.mapInput(Order.number, (candidate: SrcsetCandidate) => candidate.width);

export const avatarSource = (avatar: SceneAvatar, sizePx: number) => {
  const candidates = Array.sort(
    (avatar.srcset ?? "").split(",").flatMap((part) => {
      const match = SRCSET_CANDIDATE.exec(part.trim());

      return match === null ? [] : [{ url: match[1], width: Number(match[2]) }];
    }),
    BY_WIDTH,
  );

  return pipe(
    Array.findFirst(candidates, (candidate) => candidate.width >= sizePx),
    Option.orElse(() => Array.last(candidates)),
    Option.match({ onNone: () => avatar.url, onSome: (candidate) => candidate.url }),
  );
};
