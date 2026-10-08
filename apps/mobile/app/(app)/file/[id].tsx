import { useLocalSearchParams } from "expo-router";
import { FileViewer } from "@/components/media/FileViewer";

export default function FileReader() {
  const { id, page, size } = useLocalSearchParams<{ id: string; page?: string; size?: string }>();

  return (
    <FileViewer key={`${id}:${page ?? ""}`} id={id} requestedPage={page} requestedSize={size} />
  );
}
