import type { TeamKind } from "@reintersect/effect/schema";

export interface CircleChatSurfaceCircle {
  readonly kind: TeamKind | undefined;
  readonly external: boolean;
  readonly chatCapable: boolean;
}

interface CircleChatSurfaceOptions {
  readonly flag: boolean | undefined;
  readonly kind: TeamKind | undefined;
  readonly chatCapable: boolean;
}

export const isCircleChatSurface = ({ flag, kind, chatCapable }: CircleChatSurfaceOptions) =>
  flag === true && kind === "chat" && chatCapable;

interface CircleChatSurfaceStateOptions {
  readonly flag: boolean | undefined;
  readonly circle: CircleChatSurfaceCircle | undefined;
  readonly listedKind?: TeamKind | undefined;
  readonly settled: boolean;
}

export const circleChatSurfaceState = ({
  flag,
  circle,
  listedKind,
  settled,
}: CircleChatSurfaceStateOptions) => {
  if ((circle?.kind ?? listedKind) === "posts") return "legacy";
  if (flag === undefined) return "pending";
  if (flag !== true) return "legacy";
  if (circle === undefined) return settled ? "legacy" : "pending";
  if (circle.external && !settled) return "pending";

  return isCircleChatSurface({ flag, kind: circle.kind, chatCapable: circle.chatCapable })
    ? "chat"
    : "legacy";
};
