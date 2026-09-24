interface GranolaAttendeeInput {
  readonly name: string | null;
  readonly email?: string;
}

export interface GranolaAttendeePerson {
  readonly key: string;
  readonly label: string;
  readonly email: string | undefined;
}

const trimmed = (value: string | null | undefined) => value?.trim() ?? "";

export const granolaAttendeePeople = (
  attendees: readonly GranolaAttendeeInput[] | undefined,
): readonly GranolaAttendeePerson[] => {
  const seen = new Set<string>();

  return (attendees ?? []).flatMap((attendee) => {
    const email = trimmed(attendee.email).toLowerCase();
    const label = trimmed(attendee.name) || trimmed(attendee.email);
    const key = email || label.toLowerCase();
    if (key === "" || seen.has(key)) return [];

    seen.add(key);

    return [{ key, label, email: email === "" ? undefined : email }];
  });
};

export const granolaOwnerLabel = (
  ownerName: string | null | undefined,
  people: readonly GranolaAttendeePerson[],
) => {
  const owner = trimmed(ownerName);
  if (owner === "") return undefined;

  const lowered = owner.toLowerCase();

  return people.some(({ email, label }) => label.toLowerCase() === lowered || email === lowered)
    ? undefined
    : owner;
};
