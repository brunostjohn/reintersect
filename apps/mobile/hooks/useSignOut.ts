import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { signOutEverywhere } from "@/lib/signOut";

export const useSignOut = () => {
  const router = useRouter();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await signOutEverywhere();
    },
    onSuccess: () => {
      queryClient.clear();
      router.push("/login");
    },
  });
};
