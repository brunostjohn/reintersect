import type { AgentIdentity } from "@/components/chat/model/actorIdentityTypes";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import {
  PRESENCE_FAST_MS,
  presenceFadeIn,
  presenceFadeOut,
} from "@/components/native/presenceMotion";
import { ChatActorAvatar } from "./ChatActorAvatar";
import { memberTypers, peopleFirst, typingText } from "./typingAgent";

const MAX_TYPING_AVATARS = 3;
const TYPER_FACE_SIZE = 16;

const AGENT_TYPER: AgentIdentity = {
  kind: "agent",
  id: CIRCLE_AGENT_ACTOR_ID,
  name: m.common_labels_reintersect(),
  subtitle: null,
  avatarId: CIRCLE_AGENT_ACTOR_ID,
  href: undefined,
};

interface TyperFaceProps {
  typerId: string;
}

const TyperFace = ({ typerId }: TyperFaceProps) =>
  typerId === CIRCLE_AGENT_ACTOR_ID ? (
    <ChatActorAvatar identity={AGENT_TYPER} size={TYPER_FACE_SIZE} />
  ) : (
    <AvatarWrapper memberId={typerId} className="size-4" />
  );

export interface ChatTypersProps {
  typers: ReadonlyArray<string>;
}

export const ChatTypers = ({ typers }: ChatTypersProps) => {
  const reduceMotion = useReducedMotion();
  const ordered = peopleFirst(typers);
  const people = memberTypers(ordered);
  const [members] = useQuery(people.length > 0 && queries.people.typersMembers({ typers: people }));
  const firstTyper = members?.find((member) => member.id === ordered[0]);

  if (ordered.length === 0) return null;

  return (
    <Animated.View
      entering={presenceFadeIn(reduceMotion, PRESENCE_FAST_MS)}
      exiting={presenceFadeOut(reduceMotion)}
      className="flex-row items-center gap-2"
      testID="chatTypers"
    >
      <View className="flex-row items-center">
        {ordered.slice(0, MAX_TYPING_AVATARS).map((typerId, index) => (
          <View key={typerId} className={index > 0 ? "-ml-1.5" : undefined}>
            <TyperFace typerId={typerId} />
          </View>
        ))}
      </View>
      <Text className="text-footnote text-muted-foreground">
        {typingText({ typers: ordered, firstName: firstTyper?.user?.firstName })}
      </Text>
    </Animated.View>
  );
};
