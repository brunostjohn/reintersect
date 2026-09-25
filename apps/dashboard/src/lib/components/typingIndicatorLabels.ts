import { profileName } from "@reintersect/effect/clientUtils";

interface TypingName {
  firstName: string;
  lastName: string;
  fullName: string;
}

export const typingLabels = (members: readonly TypingName[]) => {
  const firstNames = members.map(({ firstName }) => firstName.trim());
  const normalizedFirstNames = firstNames.map((name) => name.normalize("NFKC").toLowerCase());
  const fullNames = members.map(
    (member) => member.fullName.trim() || profileName(member, "Someone"),
  );
  const shortNames = fullNames.map((fullName, index) => {
    const firstName = firstNames[index];
    const normalized = normalizedFirstNames[index];

    return firstName && normalizedFirstNames.filter((name) => name === normalized).length === 1
      ? firstName
      : fullName;
  });
  const sentence = (names: string[]) => {
    const subject =
      names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];

    return `${subject ?? "Someone"} ${members.length > 1 ? "are" : "is"} typing…`;
  };

  const accessibleLabel = sentence(fullNames);
  const compactLabels = [
    sentence(shortNames),
    `${members.length} typing…`,
    `${members.length} typing`,
  ] as const;

  return {
    accessibleLabel,
    visibleLabels:
      members.length === 1 ? ([accessibleLabel, ...compactLabels] as const) : compactLabels,
  };
};

interface FitTypingLabelOptions {
  availableWidth: number;
  avatarWidth: number;
  avatarStep: number;
  gap: number;
  memberCount: number;
  labelWidths: readonly number[];
}

export const fitTypingLabel = ({
  availableWidth,
  avatarWidth,
  avatarStep,
  gap,
  memberCount,
  labelWidths,
}: FitTypingLabelOptions) => {
  const maximumAvatars = Math.min(3, memberCount);
  const countWidth = labelWidths.at(-1) ?? 0;
  const avatarsWidth = (count: number) => avatarWidth + avatarStep * (count - 1);
  const avatarCount =
    Array.from({ length: maximumAvatars }, (_, index) => maximumAvatars - index).find(
      (count) => avatarsWidth(count) + gap + countWidth <= availableWidth,
    ) ?? Math.min(1, memberCount);
  const remainingWidth = availableWidth - avatarsWidth(avatarCount) - gap;
  const fittingIndex = labelWidths.findIndex((width) => width <= remainingWidth);

  return {
    avatarCount,
    labelIndex: fittingIndex < 0 ? labelWidths.length - 1 : fittingIndex,
  };
};
