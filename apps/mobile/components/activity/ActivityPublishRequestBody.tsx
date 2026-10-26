import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { ActivityIndicator, View } from "react-native";
import { ActivitySourceSection } from "./ActivitySourceSection";
import { publishAccessLine, publishesInPlace, publishHandledLine } from "./publishRequest";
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
    <View testID="activityPublishRequest">
      {handled === null ? (
        <Text className="font-medium text-[15px] text-foreground leading-5">
          {m.activity_publish_statement({
            app: request.app.name,
            version: request.version.number,
          })}
        </Text>
      ) : null}
      <Text testID="activityPublishAccess" className="mt-1 text-[13px] text-muted-foreground">
        {publishAccessLine(request)}
      </Text>
      {handled === null ? (
        <>
          <Text className="mt-1 text-[13px] text-muted-foreground">
            {inPlace
              ? m.activity_publish_context({ version: request.version.number })
              : m.activity_publish_review_context()}
          </Text>
          <View testID="activityPublishActions" className="mt-3 flex-row gap-2">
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
        <Text testID="activityPublishHandled" className="mt-3 text-[13px] text-foreground">
          {handled}
        </Text>
      )}
      {request.app.description ? (
        <ActivitySourceSection
          label={m.activity_publish_about({ app: request.app.name })}
          note={null}
        >
          <Text numberOfLines={4} className="text-[15px] text-foreground leading-6">
            {request.app.description}
          </Text>
        </ActivitySourceSection>
      ) : null}
    </View>
  );
};
