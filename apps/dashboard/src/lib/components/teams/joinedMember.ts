interface JoinableMembership {
  readonly joinedAt?: number | null;
}

export const isJoinedMember = (membership: JoinableMembership | null | undefined) =>
  membership?.joinedAt != null;
