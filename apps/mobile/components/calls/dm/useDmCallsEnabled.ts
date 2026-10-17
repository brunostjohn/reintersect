import { useCallsEnabled } from "@/components/calls/useCallsEnabled";
import { useCircleChatFlag } from "@/hooks/useCircleChatFlag";

export const useDmCallsFlag = () => {
  const circleChat = useCircleChatFlag();
  const calls = useCallsEnabled();

  return circleChat === undefined ? undefined : circleChat && calls;
};

export const useDmCallsEnabled = () => useDmCallsFlag() === true;
