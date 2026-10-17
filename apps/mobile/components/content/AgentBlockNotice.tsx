import { ContentCard } from "@reintersect/tiptap/react-native";
import { CircleAlert, Lock } from "lucide-react-native";
import { Icon } from "@/components/native/Icon";

export interface AgentBlockNoticeProps {
  title: string;
  subtitle?: string;
  reason: "error" | "unavailable";
}

export const AgentBlockNotice = ({ title, subtitle, reason }: AgentBlockNoticeProps) => (
  <ContentCard
    title={title}
    titleClassName="font-normal text-muted-foreground"
    subtitle={subtitle}
    subtitleNumberOfLines={3}
    leading={<Icon icon={reason === "error" ? CircleAlert : Lock} size={18} />}
    followSurface
  />
);
