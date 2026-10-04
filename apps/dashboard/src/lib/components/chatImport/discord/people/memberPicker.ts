import type { MemberPickerOption, PickableMember } from "./types";
import { Array, HashSet, Option, Order, pipe, String } from "effect";

const BY_NAME = Order.mapInput(Order.string, (option: MemberPickerOption) =>
  option.name.toLowerCase(),
);

export const memberPickerOptions = (
  members: readonly PickableMember[],
  excluded: HashSet.HashSet<string>,
) =>
  pipe(
    members,
    Array.filterMap(({ id, user }) =>
      Option.map(Option.fromNullable(user), ({ name, email, image }) => ({
        id,
        name,
        email,
        imageUrl: image ?? null,
      })),
    ),
    Array.filter(({ id }) => !HashSet.has(excluded, id)),
    Array.sort(BY_NAME),
  );

export const searchMemberOptions = (options: readonly MemberPickerOption[], query: string) => {
  const terms = Array.filter(query.trim().toLowerCase().split(/\s+/), String.isNonEmpty);

  return Array.filter(options, ({ name, email }) =>
    Array.every(
      terms,
      (term) => name.toLowerCase().includes(term) || email.toLowerCase().includes(term),
    ),
  );
};
