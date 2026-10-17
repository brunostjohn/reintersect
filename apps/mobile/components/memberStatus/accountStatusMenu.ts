import type {
  ActiveCustomStatus,
  MemberPresenceOverride,
  MemberStatusDuration,
} from "@reintersect/effect/schema";
import type { NativeMenuItem } from "@/components/native/types";
import type { PresenceChoice } from "@/lib/presence/types";
import type { AccountStatusMenuActions, AccountStatusMenuOptions } from "./types";
import { m } from "@reintersect/copy/messages";
import { MEMBER_PRESENCE_OVERRIDES, MEMBER_STATUS_DURATIONS } from "@reintersect/effect/schema";
import { Array } from "effect";
import { describeStatusUntil, presenceChoiceLabel } from "@/lib/presence/memberStatus";
import { durationLabel, PRESENCE_CHOICE_ICONS, unicodeStatusEmoji } from "./statusChoices";

const withSubtitle = (subtitle: string | null) => (subtitle === null ? {} : { subtitle });

const meetingItem = (): NativeMenuItem => ({
  label: m.member_status_in_meeting(),
  icon: "calendar-days",
  subtitle: m.member_status_in_call_note(),
  disabled: true,
});

const customStatusItem = (
  { emoji, text, until }: ActiveCustomStatus,
  onPress: () => void,
): NativeMenuItem => {
  const label = text || m.member_status_edit();
  const glyph = unicodeStatusEmoji(emoji);
  const identity =
    glyph === null ? { label, icon: "smile" as const } : { label: `${glyph} ${label}` };

  return { ...identity, ...withSubtitle(describeStatusUntil(until)), onPress };
};

const statusItems = (
  customStatus: ActiveCustomStatus | null,
  actions: AccountStatusMenuActions,
): ReadonlyArray<NativeMenuItem> => {
  if (customStatus === null) {
    return [{ label: m.member_status_set(), icon: "smile-plus", onPress: actions.editStatus }];
  }

  return [
    customStatusItem(customStatus, actions.editStatus),
    { label: m.member_status_clear(), icon: "x", onPress: actions.clearStatus },
  ];
};

const durationItems = (
  override: MemberPresenceOverride,
  actions: AccountStatusMenuActions,
): ReadonlyArray<NativeMenuItem> => {
  const [timed, untilOff] = Array.partition(
    MEMBER_STATUS_DURATIONS,
    (duration) => duration === "forever",
  );
  const item = (duration: MemberStatusDuration): NativeMenuItem => ({
    label: durationLabel(duration),
    onPress: () => actions.choosePreset(override, duration),
  });

  return [
    { inline: true, label: "", submenu: Array.map(timed, item) },
    { inline: true, label: "", submenu: Array.map(untilOff, item) },
    {
      inline: true,
      label: "",
      submenu: [
        { label: m.mobile_status_until_custom(), onPress: () => actions.chooseCustom(override) },
      ],
    },
  ];
};

interface ChoiceSubtitleOptions {
  readonly choice: PresenceChoice;
  readonly activeChoice: PresenceChoice;
  readonly activeUntil: string | null;
}

const choiceSubtitle = ({ choice, activeChoice, activeUntil }: ChoiceSubtitleOptions) => {
  if (choice !== activeChoice) return null;

  return activeUntil ?? m.member_status_current();
};

const availabilityItem = ({ override, actions }: AccountStatusMenuOptions): NativeMenuItem => {
  const activeChoice = override?.override ?? "online";
  const activeUntil = describeStatusUntil(override?.until ?? null);

  return {
    label: presenceChoiceLabel(activeChoice),
    icon: PRESENCE_CHOICE_ICONS[activeChoice],
    ...withSubtitle(activeUntil),
    submenu: [
      {
        label: presenceChoiceLabel("online"),
        icon: PRESENCE_CHOICE_ICONS.online,
        checked: activeChoice === "online",
        onPress: actions.chooseOnline,
      },
      ...Array.map(MEMBER_PRESENCE_OVERRIDES, (choice) => ({
        label: presenceChoiceLabel(choice),
        icon: PRESENCE_CHOICE_ICONS[choice],
        ...withSubtitle(choiceSubtitle({ choice, activeChoice, activeUntil })),
        submenu: durationItems(choice, actions),
      })),
    ],
  };
};

export const accountStatusMenuItems = (
  options: AccountStatusMenuOptions,
): ReadonlyArray<NativeMenuItem> => [
  {
    inline: true,
    label: "",
    submenu: [
      ...(options.inCall ? [meetingItem()] : []),
      ...statusItems(options.customStatus, options.actions),
      availabilityItem(options),
    ],
  },
  {
    inline: true,
    label: "",
    submenu: [
      {
        label: m.member_profile_edit_menu_item(),
        icon: "user-pen",
        onPress: options.actions.editProfile,
      },
    ],
  },
];
