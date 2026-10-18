import type { CircleTopbarMember } from "./types";

interface CircleTopbarParticipantsOptions {
  readonly local: ReadonlyArray<CircleTopbarMember>;
  readonly self: CircleTopbarMember | undefined;
  readonly external: ReadonlyArray<CircleTopbarMember>;
}

export const circleTopbarParticipants = ({
  local,
  self,
  external,
}: CircleTopbarParticipantsOptions) => {
  const localFaces = local.length === 0 && self !== undefined ? [self] : local;

  return [...external.slice(0, 1), ...localFaces, ...external.slice(1)];
};
