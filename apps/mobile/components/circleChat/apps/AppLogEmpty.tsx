import type { AppLogLoadState } from "./appLogFilters";
import { m } from "@reintersect/copy/messages";
import { CircleAlert } from "lucide-react-native";
import { ViewMessage } from "@/components/circleChat/views/shared/ViewMessage";

export interface AppLogEmptyProps {
  state: AppLogLoadState;
  filtered: boolean;
  streamName: string | null;
  search: string | undefined;
  onClearFilters: () => void;
  onRetry: () => void;
}

export const AppLogEmpty = ({
  state,
  filtered,
  streamName,
  search,
  onClearFilters,
  onRetry,
}: AppLogEmptyProps) => {
  if (state === "error") {
    return (
      <ViewMessage
        testID="appLogError"
        icon={CircleAlert}
        body={m.circles_apps_log_load_failed()}
        action={{ label: m.common_actions_try_again(), onPress: onRetry }}
      />
    );
  }
  if (state !== "empty") return null;
  if (!filtered) return <ViewMessage testID="appLogEmpty" body={m.circles_apps_log_empty_all()} />;

  const clear = { label: m.circles_apps_log_clear_filters(), onPress: onClearFilters };

  if (streamName !== null) {
    return (
      <ViewMessage
        testID="appLogEmptyFiltered"
        body={m.circles_apps_log_empty_stream({ streamName })}
        action={clear}
      />
    );
  }

  return (
    <ViewMessage
      testID="appLogEmptyFiltered"
      title={
        search === undefined
          ? m.circles_apps_log_empty_filtered()
          : m.circles_apps_log_empty_query({ query: search })
      }
      body={m.circles_apps_log_empty_filtered_body()}
      action={clear}
    />
  );
};
