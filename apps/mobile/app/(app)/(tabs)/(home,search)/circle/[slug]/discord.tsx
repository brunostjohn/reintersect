import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ArchiveScreen } from "@/components/chatArchive/ArchiveScreen";

export default function CircleDiscordArchiveScreen() {
  const { slug, message } = useLocalSearchParams<{ slug: string; message?: string }>();
  const [retry, setRetry] = useState(0);

  return (
    <ArchiveScreen
      key={`${slug}:${retry}`}
      slug={slug}
      provider="discord"
      messageId={message}
      onRetry={() => setRetry((current) => current + 1)}
    />
  );
}
