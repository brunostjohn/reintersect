import type { QueryResultType } from "@reintersect/database/zero";
import type { SourceLoad } from "./ActivitySourceSection";
import type { ActivityDetailBodyProps, ActivityPersonView } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { cn, Text } from "@reintersect/ui-react-native";
import { getCircleMembersCountQuery, MEMBER_COUNT_LIMIT, queries } from "@reintersect/zero";
import { UsersRound } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { MachineText } from "@/components/circleChat/machine/MachineText";
import { Icon } from "@/components/native/Icon";
import { compactTimeAgo } from "@/components/posts/compactTime";
import { MACHINE_TITLE_TONE } from "@/components/posts/conversationText";
import { ActivityDetailFact, ActivityDetailFrame, detailStatus } from "./ActivityDetailFrame";
import { ActivityFace, ActivitySubjectGlyph } from "./ActivityGlyphs";
import { ActivitySourceSection, sourceNoteOf } from "./ActivitySourceSection";
import { circleDecidedQuery, circleRecentQuery } from "./activityDetailQueries";
import { promiseRecipients } from "./activityPromise";

const FACEPILE = 3;

const ROW_TITLE = "min-w-0 flex-1 text-[15px] leading-5";

interface MembersLabelOptions {
  readonly people: ReadonlyArray<ActivityPersonView>;
  readonly count: number;
  readonly capped: boolean;
}

const membersLabelOf = ({ people, count, capped }: MembersLabelOptions) => {
  if (count <= FACEPILE && people.length === count) return promiseRecipients(people);

  return capped
    ? m.activity_circle_members_capped({ count })
    : m.activity_circle_members({ count });
};

type CircleCard = QueryResultType<ReturnType<typeof circleRecentQuery>>[number];

interface ConversationListProps {
  readonly cards: ReadonlyArray<CircleCard>;
  readonly onOpen: ActivityDetailBodyProps["onOpen"];
}

interface RecentConversationsProps extends ConversationListProps {
  readonly loaded: SourceLoad;
}

const RecentConversations = ({ cards, loaded, onOpen }: RecentConversationsProps) => {
  if (cards.length === 0 && loaded === "complete") return null;

  return (
    <ActivitySourceSection
      label={m.activity_circle_recent()}
      note={cards.length === 0 ? sourceNoteOf(loaded) : null}
    >
      {cards.length === 0 ? (
        <ActivityIndicator testID="activitySourceLoading" />
      ) : (
        <ConversationList cards={cards} onOpen={onOpen} />
      )}
    </ActivitySourceSection>
  );
};

const ConversationList = ({ cards, onOpen }: ConversationListProps) => {
  const [now] = useState(Date.now);

  return (
    <View>
      {cards.map((card) => (
        <Pressable
          key={card.id}
          testID="activityCircleConversation"
          accessibilityRole="link"
          onPress={() => onOpen({ pathname: "/conversation/[id]", params: { id: card.id } })}
          className="-mx-2 min-h-11 flex-row items-center gap-2 rounded-md px-2 active:bg-muted/50"
        >
          <ActivitySubjectGlyph entry={{ subjectKind: "conversation", phase: card.phase }} />
          {card.titleSource === "machine" ? (
            <MachineText
              text={card.titleText}
              numberOfLines={1}
              className={cn(ROW_TITLE, MACHINE_TITLE_TONE)}
            />
          ) : (
            <Text numberOfLines={1} className={cn(ROW_TITLE, "text-foreground")}>
              {card.titleText}
            </Text>
          )}
          <Text className="text-[11px] text-muted-foreground tabular-nums">
            {compactTimeAgo(card.lastMessageAt, now)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
};

export const ActivityCircleBody = ({ entry, onOpen }: ActivityDetailBodyProps) => {
  const [found, details] = useQuery(queries.circles.byId({ circleId: entry.subjectId }));
  const circle = found !== undefined && found.id === entry.subjectId ? found : undefined;
  const slug = circle?.slug ?? entry.circle?.slug ?? "";
  const [memberResult, memberDetails] = useQuery(
    slug !== "" && getCircleMembersCountQuery({ circleSlug: slug }),
  );
  const memberRows = memberResult ?? [];
  const [recentRows, recentDetails] = useQuery(circleRecentQuery(entry.subjectId));
  const [decided] = useQuery(circleDecidedQuery(entry.subjectId));
  const recent = recentRows.filter(({ id }) => !decided.some((card) => card.id === id));
  const membersKnown = memberDetails.type === "complete" || memberRows.length > 0;
  const count = Math.min(memberRows.length, MEMBER_COUNT_LIMIT - 1);
  const people = memberRows.slice(0, FACEPILE).flatMap(({ member }): ActivityPersonView[] =>
    member?.user
      ? [
          {
            id: member.id,
            name: member.user.name,
            firstName: member.user.name.split(" ")[0] ?? member.user.name,
            image: member.user.image ?? null,
          },
        ]
      : [],
  );
  const membersLabel = membersLabelOf({
    people,
    count,
    capped: memberRows.length >= MEMBER_COUNT_LIMIT,
  });

  return (
    <ActivityDetailFrame
      kind="circle"
      status={detailStatus(circle !== undefined, details)}
      missing={m.activity_circle_missing()}
      onRetry={details.type === "error" ? details.retry : undefined}
      facts={
        membersKnown && count > 0 ? (
          <ActivityDetailFact
            lead={
              people.length > 0 ? (
                <View className="flex-row items-center">
                  {people.map((person, index) => (
                    <View key={person.id} className={index === 0 ? undefined : "-ml-1"}>
                      <ActivityFace person={person} className="size-5" />
                    </View>
                  ))}
                </View>
              ) : (
                <Icon icon={UsersRound} size={14} />
              )
            }
          >
            {membersLabel}
          </ActivityDetailFact>
        ) : undefined
      }
    >
      {circle?.description ? (
        <Text testID="activityCircleDescription" className="mt-4 text-[13px] text-muted-foreground">
          {circle.description}
        </Text>
      ) : null}
      <RecentConversations cards={recent} loaded={recentDetails.type} onOpen={onOpen} />
      {decided.length === 0 ? null : (
        <ActivitySourceSection label={m.activity_circle_decisions()} note={null}>
          <ConversationList cards={decided} onOpen={onOpen} />
        </ActivitySourceSection>
      )}
    </ActivityDetailFrame>
  );
};
