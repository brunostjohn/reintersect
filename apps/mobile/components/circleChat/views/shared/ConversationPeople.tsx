import type { ChatAuthor } from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";
import { View } from "react-native";
import { ChatActorAvatar } from "@/components/chat/rows/ChatActorAvatar";
import { FaceStack } from "@/components/chat/rows/FaceStack";

const MAX_FACES = 3;

const faceKey = ({ actorId }: ChatAuthor) => actorId;

const renderFace = ({ identity }: ChatAuthor, size: number) => (
  <ChatActorAvatar identity={identity} size={size} />
);

export interface ConversationPeopleProps {
  people: ReadonlyArray<ChatAuthor>;
}

export const ConversationPeople = ({ people }: ConversationPeopleProps) => {
  if (people.length === 0) return null;

  const shown = Array.take(people, MAX_FACES);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={m.circle_chat_views_conversations_people({ count: people.length })}
    >
      <FaceStack
        faces={shown}
        keyOf={faceKey}
        renderFace={renderFace}
        overflow={people.length - shown.length}
      />
    </View>
  );
};
