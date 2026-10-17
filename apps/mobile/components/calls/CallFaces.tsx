import type { CallPerson } from "@/components/calls/types";
import { cn, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { Blobatar } from "@/components/Blobatar";
import { Facehash, facehashInitials } from "@/components/Facehash";
import { avatarRung } from "@/lib/apolloCdn";

const FACE_LIMIT = 3;
const FACE_SIZE = 22;
const RING_WIDTH = 1;

const RING_CLASSES = { background: "border-background", card: "border-card" };

export type CallFacesRing = keyof typeof RING_CLASSES;

export interface CallFaceProps {
  person: CallPerson;
  size?: number;
  dimmed?: boolean;
}

const Face = ({ person, size }: Required<Pick<CallFaceProps, "person" | "size">>) => {
  if (person.kind === "agent") {
    return <Blobatar id={person.identity ?? person.id} size={size} name={person.name} />;
  }
  if (person.memberId === null) {
    return <Facehash id={person.id} initials={facehashInitials(person.name)} size={size} />;
  }
  return (
    <AvatarWrapper
      memberId={person.memberId}
      user={person.user}
      className="size-full"
      imageWidth={avatarRung(size)}
    />
  );
};

export const CallFace = ({ person, size = FACE_SIZE, dimmed = false }: CallFaceProps) => (
  <View
    className={cn("overflow-hidden rounded-full", dimmed && "opacity-50")}
    style={{ height: size, width: size }}
  >
    <Face person={person} size={size} />
  </View>
);

export interface CallFacesProps {
  people: readonly CallPerson[];
  dimmed?: boolean;
  size?: number;
  ring?: CallFacesRing;
}

export const CallFaces = ({
  people,
  dimmed = false,
  size = FACE_SIZE,
  ring = "background",
}: CallFacesProps) => {
  const overflow = people.length - FACE_LIMIT;
  const overlap = -Math.round(size * 0.4);

  if (people.length === 0) return null;

  return (
    <View
      className="flex-row items-center"
      accessibilityLabel={people.map(({ name }) => name).join(", ")}
    >
      {people.slice(0, FACE_LIMIT).map((person, index) => (
        <View
          key={person.id}
          className={cn("rounded-full", RING_CLASSES[ring])}
          style={{ borderWidth: RING_WIDTH, marginLeft: index === 0 ? 0 : overlap }}
        >
          <CallFace person={person} size={size} dimmed={dimmed} />
        </View>
      ))}
      {overflow > 0 ? (
        <View
          className={cn("items-center justify-center rounded-full bg-muted", RING_CLASSES[ring])}
          style={{
            borderWidth: RING_WIDTH,
            height: size + RING_WIDTH * 2,
            marginLeft: overlap,
            minWidth: size + RING_WIDTH * 2,
          }}
        >
          <Text className="px-1 font-semibold text-[10px] text-muted-foreground tabular-nums">
            {`+${overflow}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
};
