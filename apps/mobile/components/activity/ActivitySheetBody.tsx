import type { ActivitySheetRequest } from "./ActivityItemSheet";
import type { ActivityDetailBodyProps } from "./types";
import type { useActivityItem } from "./useActivityItem";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { Timestamp } from "@/components/Timestamp";
import { ActivityAppStreamBody } from "./ActivityAppStreamBody";
import { ActivityCallBody } from "./ActivityCallBody";
import { ActivityCircleBody } from "./ActivityCircleBody";
import { ActivityIntegrationBody } from "./ActivityIntegrationBody";
import { ActivityModelAccountBody } from "./ActivityModelAccountBody";
import { ActivityMoveRequestBody } from "./ActivityMoveRequestBody";
import { ActivityPromiseBody } from "./ActivityPromiseBody";
import { ActivityPublishRequestBody } from "./ActivityPublishRequestBody";

export const publishPath = (requestId: string) =>
  `/apps/install?publish=${encodeURIComponent(requestId)}`;

export interface ActivitySheetBodyProps extends ActivityDetailBodyProps {
  readonly request: ActivitySheetRequest;
  readonly promise: ReturnType<typeof useActivityItem>["promise"];
}

const ActivityDetailBody = (props: ActivityDetailBodyProps) => {
  if (props.entry.subjectKind === "call") return <ActivityCallBody {...props} />;
  if (props.entry.subjectKind === "circle") return <ActivityCircleBody {...props} />;
  if (props.entry.subjectKind === "moveRequest") return <ActivityMoveRequestBody {...props} />;
  if (props.entry.subjectKind === "integration") return <ActivityIntegrationBody {...props} />;
  if (props.entry.subjectKind === "modelAccount") return <ActivityModelAccountBody {...props} />;

  return <ActivityAppStreamBody {...props} />;
};

export const ActivitySheetBody = ({ request, promise, ...detail }: ActivitySheetBodyProps) => {
  const { entry, onOpen } = detail;

  if (request.kind === "promise") return <ActivityPromiseBody promise={promise} />;
  if (request.kind === "detail" && !entry.unavailable) return <ActivityDetailBody {...detail} />;
  if (entry.subjectKind === "appPublishRequest" && !entry.unavailable) {
    return (
      <ActivityPublishRequestBody
        requestId={entry.subjectId}
        onReview={(path) => onOpen({ pathname: "/web", params: { path } })}
      />
    );
  }

  return (
    <View className="gap-1.5">
      <Timestamp timestamp={entry.lastEventAt} size="xs" />
      {entry.summary === null ? null : (
        <Text className="text-[13px] text-foreground/85">{entry.summary}</Text>
      )}
      {entry.unavailable ? (
        <View testID="activityUnavailable" className="gap-1">
          <Text className="font-medium text-[15px] text-foreground">
            {m.activity_unavailable_title()}
          </Text>
          <Text className="text-[13px] text-muted-foreground">
            {entry.circle === null
              ? m.activity_unavailable_body()
              : m.activity_unavailable_body_circle({ circle: entry.circle.name })}
          </Text>
        </View>
      ) : null}
    </View>
  );
};
