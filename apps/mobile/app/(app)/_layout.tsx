import { Stack } from "expo-router";
import { ZeroProvider } from "@/lib/zero";

export default function Layout() {
  return (
    <ZeroProvider>
      <Stack />
    </ZeroProvider>
  );
}
