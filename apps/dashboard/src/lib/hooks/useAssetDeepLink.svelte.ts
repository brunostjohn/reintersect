import type { AssetPermalinkTarget } from "@reintersect/effect/schema";
import type { FilePreviewSource } from "@reintersect/ui/file-preview";
import type { LocatedGalleryItem } from "@reintersect/ui/image-gallery";
import { m } from "@reintersect/copy/messages";
import { getFilePreviewAnalytics, reportFilePreviewOutcome } from "@reintersect/ui/file-preview";
import { provideGalleryDirectory } from "@reintersect/ui/image-gallery";
import { Duration, Effect, Fiber, Option } from "effect";
import { untrack } from "svelte";
import { toast } from "svelte-sonner";
import { page } from "$app/state";
import { useAssetPermalink } from "./usePermalinkHash.svelte";

export const ASSET_DEEP_LINK_DEADLINE = Duration.seconds(8);

export interface AssetDeepLinkOptions {
  source: FilePreviewSource;
}

const fileCardOf = (fileUploadId: string) =>
  document.querySelector(`file[data-id="${CSS.escape(fileUploadId)}"]`)?.parentElement;

export const useAssetDeepLink = ({ source }: AssetDeepLinkOptions) => {
  const directory = provideGalleryDirectory();
  const analytics = getFilePreviewAnalytics();
  const target = useAssetPermalink();
  const handled = { hash: "" };
  const scrolled = { hash: "" };

  const located = $derived(
    target.current &&
      Option.getOrUndefined(
        directory.locate({ fileId: target.current.fileUploadId, page: target.current.page }),
      ),
  );

  const open = (asset: AssetPermalinkTarget, { gallery, item }: LocatedGalleryItem) => {
    item.element.scrollIntoView({ block: "center" });
    if (!gallery.openDocument({ fileId: asset.fileUploadId, page: asset.page })) return;

    reportFilePreviewOutcome(analytics, {
      event: "file_preview_opened",
      properties: { kind: item.document?.kind ?? "image", source, trigger: "deep_link" },
    });
  };

  const scrollCard = (asset: AssetPermalinkTarget, hash: string) => {
    if (scrolled.hash === hash) return true;

    const card = fileCardOf(asset.fileUploadId);
    if (!card) return false;

    scrolled.hash = hash;
    card.scrollIntoView({ block: "center" });
    return true;
  };

  const expire = (asset: AssetPermalinkTarget, hash: string) => {
    if (handled.hash === hash) return;

    handled.hash = hash;
    if (scrollCard(asset, hash)) return;

    toast.info(m.common_feedback_linked_file_not_found());
  };

  $effect(() => {
    const { hash } = page.url;
    const asset = target.current;

    if (!asset) {
      handled.hash = "";
      scrolled.hash = "";
      return;
    }
    if (!located || handled.hash === hash) return;

    handled.hash = hash;
    untrack(() => open(asset, located));
  });

  $effect(() => {
    const { hash } = page.url;
    const asset = target.current;

    if (!asset || handled.hash === hash) return;

    const fiber = Effect.runFork(
      Effect.sleep(ASSET_DEEP_LINK_DEADLINE).pipe(
        Effect.andThen(Effect.sync(() => expire(asset, hash))),
      ),
    );

    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  });

  $effect(() => {
    const { hash } = page.url;
    const asset = target.current;

    if (!asset || untrack(() => scrollCard(asset, hash))) return;

    const observer = new MutationObserver(() => {
      if (handled.hash === hash || scrollCard(asset, hash)) observer.disconnect();
    });

    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  });
};
