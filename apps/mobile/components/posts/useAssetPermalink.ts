import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";

export interface AssetPermalinkOptions {
  postId: string | undefined;
  assetId: string | undefined;
  assetPage: string | undefined;
}

export const useAssetPermalink = ({ postId, assetId, assetPage }: AssetPermalinkOptions) => {
  const router = useRouter();
  const opened = useRef<string | null>(null);

  useEffect(() => {
    if (!(postId && assetId)) return;
    const target = `${postId}:${assetId}:${assetPage ?? ""}`;
    if (opened.current === target) return;
    opened.current = target;
    router.push({
      pathname: "/file/[id]",
      params: { id: assetId, ...(assetPage && { page: assetPage }) },
    });
  }, [postId, assetId, assetPage, router]);
};
