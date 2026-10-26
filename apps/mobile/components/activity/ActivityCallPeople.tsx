import type { ActivityCallPerson, ActivityCallPersonState } from "./activityCallRoster";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { CircleCheck, CircleHelp, CircleX, Mail } from "lucide-react-native";
import { View } from "react-native";
import { CallFace } from "@/components/calls/CallFaces";
import { Icon } from "@/components/native/Icon";
import { useStatusColor } from "@/hooks/useStatusColor";
import { ActivitySourceSection } from "./ActivitySourceSection";

const PERSON_FACE = 28;

const RSVP = {
  going: { icon: CircleCheck, label: m.activity_call_person_going },
  maybe: { icon: CircleHelp, label: m.activity_call_person_maybe },
  declined: { icon: CircleX, label: m.activity_call_person_declined },
} as const;

const rsvpOf = (state: ActivityCallPersonState) =>
  state === "going" || state === "maybe" || state === "declined" ? RSVP[state] : null;

const PersonRow = ({ entry }: { entry: ActivityCallPerson }) => {
  const success = useStatusColor("success");
  const rsvp = rsvpOf(entry.state);

  return (
    <View className="min-h-9 min-w-0 flex-row items-center gap-3">
      {entry.email ? (
        <View
          className="items-center justify-center rounded-full bg-muted"
          style={{ height: PERSON_FACE, width: PERSON_FACE }}
        >
          <Icon icon={Mail} size={14} tone="secondary" />
        </View>
      ) : (
        <CallFace person={entry.person} size={PERSON_FACE} />
      )}
      <Text numberOfLines={1} className="min-w-0 flex-1 text-[15px] text-foreground">
        {entry.person.name}
      </Text>
      {rsvp === null ? null : (
        <View accessible accessibilityRole="image" accessibilityLabel={rsvp.label()}>
          <Icon icon={rsvp.icon} size={16} color={entry.state === "going" ? success : undefined} />
        </View>
      )}
    </View>
  );
};

export interface ActivityCallPeopleProps {
  readonly label: string;
  readonly people: ReadonlyArray<ActivityCallPerson>;
}

export const ActivityCallPeople = ({ label, people }: ActivityCallPeopleProps) => (
  <ActivitySourceSection label={label} note={null}>
    <View testID="activityCallPeople" className="gap-1">
      {people.map((entry) => (
        <PersonRow key={entry.person.id} entry={entry} />
      ))}
    </View>
  </ActivitySourceSection>
);
