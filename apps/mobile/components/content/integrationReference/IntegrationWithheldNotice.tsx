import type { IntegrationWithheldAccess } from "@reintersect/tiptap/isomorphic/blockUiView";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Lock, SearchX, Unplug } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";

const NOTICE_ICONS = { notFound: SearchX, forbidden: Lock, unauthorized: Unplug };

const TEXT_CLASS = "text-[13px] text-muted-foreground leading-[19px]";

interface NoticeProps {
  readonly access: IntegrationWithheldAccess;
  readonly noun: string;
  readonly appName: string | undefined;
}

const noticeMessage = ({ access, noun, appName }: NoticeProps) => {
  if (access === "notFound") return m.integration_references_not_found({ noun });
  if (access === "forbidden") return m.integration_references_forbidden({ noun });

  return m.integration_references_unauthorized({
    app: appName ?? m.integration_references_app_fallback(),
  });
};

export const IntegrationWithheldNotice = (props: NoticeProps) => (
  <View className="min-w-0 flex-row items-start gap-2">
    <View className="h-[19px] justify-center">
      <Icon icon={NOTICE_ICONS[props.access]} size={14} tone="secondary" />
    </View>
    <View className="min-w-0 flex-1 gap-1">
      <Text className={TEXT_CLASS}>{noticeMessage(props)}</Text>
      {props.access === "unauthorized" ? (
        <Text className={TEXT_CLASS}>{m.integration_references_unauthorized_admin()}</Text>
      ) : null}
    </View>
  </View>
);
