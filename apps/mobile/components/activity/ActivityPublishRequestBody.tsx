import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { ActivityIndicator, View } from "react-native";
import { ActivitySourceSection } from "./ActivitySourceSection";
import { publishesInPlace, publishHandledLine } from "./publishRequest";
import { usePublishRequest } from "./usePublishRequest";

export interface ActivityPublishRequestBodyProps {
  readonly requestId: string;
  readonly onReview: (path: string) => void;
}

export const ActivityPublishRequestBody = ({
  requestId,
  onReview,
}: ActivityPublishRequestBodyProps) => {
  const publish = usePublishRequest(requestId);
  const { request } = publish;

  if (request === null) {
    if (publish.failed) {
      return (
        <View testID="activityPublishFailed" className="flex-row items-center gap-2">
          <Text className="flex-1 text-[13px] text-muted-foreground">
            {m.activity_detail_load_failed()}
          </Text>
          <Button variant="ghost" size="sm" onPress={publish.retry}>
            <Text className="text-[13px]">{m.common_actions_try_again()}</Text>
          </Button>
        </View>
      );
    }

    return publish.missing ? (
      <Text testID="activityPublishMissing" className="text-[13px] text-muted-foreground">
        {m.activity_publish_missing()}
      </Text>
    ) : (
      <ActivityIndicator testID="activityPublishLoading" />
    );
  }

  const handled = publishHandledLine(request);
  const inPlace = publishesInPlace(request);
  const reviewPath = `/apps/install?publish=${encodeURIComponent(requestId)}`;

  return (
    <View testID="activityPublishRequest" className="gap-3">
      <View className="gap-1">
        <Text className="text-[13px] text-muted-foreground">
          {m.activity_publish_version({ app: request.app.name, version: request.version.number })}
        </Text>
        <Text className="text-[13px] text-muted-foreground">
          {m.activity_publish_asked_by({ name: request.requester.name })}
        </Text>
      </View>
      {handled === null ? (
        <>
          <Text className="text-[13px] text-muted-foreground">
            {inPlace
              ? m.activity_publish_context({ version: request.version.number })
              : m.activity_publish_review_context()}
          </Text>
          <View testID="activityPublishActions" className="flex-row gap-2">
            {inPlace ? (
              <>
                <Button
                  variant="brand"
                  size="sm"
                  disabled={publish.pending}
                  onPress={publish.approve}
                >
                  <Text className="text-[13px]">{m.apps_install_publish_approve()}</Text>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={publish.pending}
                  onPress={publish.decline}
                >
                  <Text className="text-[13px]">{m.apps_install_publish_decline()}</Text>
                </Button>
              </>
            ) : (
              <Button variant="brand" size="sm" onPress={() => onReview(reviewPath)}>
                <Text className="text-[13px]">{m.activity_publish_review()}</Text>
              </Button>
            )}
          </View>
        </>
      ) : (
        <Text testID="activityPublishHandled" className="text-[13px] text-muted-foreground">
          {handled}
        </Text>
      )}
      <ActivitySourceSection note={request.app.description ? null : m.activity_source_unlinked()}>
        <Text numberOfLines={4} className="text-[13px] text-foreground/85">
          {request.app.description}
        </Text>
      </ActivitySourceSection>
    </View>
  );
};
