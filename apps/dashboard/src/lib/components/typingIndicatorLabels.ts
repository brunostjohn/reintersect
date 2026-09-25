import { m } from "@reintersect/copy/messages";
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
    (member) => member.fullName.trim() || profileName(member, m.sidebar_chrome_typing_someone()),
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
      names.length > 1
        ? m.sidebar_chrome_typing_names_list({
            names: names.slice(0, -1).join(", "),
            last: names.at(-1) ?? "",
          })
        : names[0];

    return m.sidebar_chrome_typing_text({
      count: members.length,
      subject: subject ?? m.sidebar_chrome_typing_someone(),
    });
  };

  const accessibleLabel = sentence(fullNames);
  const compactLabels = [
    sentence(shortNames),
    m.sidebar_chrome_typing_count_ellipsis({ count: members.length }),
    m.sidebar_chrome_typing_count({ count: members.length }),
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
