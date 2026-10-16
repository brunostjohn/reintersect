import type { MentionPinnedItem } from "@reintersect/tiptap-svelte";
import type { InstalledIntegrationApp } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";

export const APP_MENTIONED_EVENT = "app.mentioned";

export const appMentionItemsOf = (apps: ReadonlyArray<InstalledIntegrationApp>) =>
  Array.filterMap(apps, (app) =>
    Option.map(
      Option.liftPredicate(
        app,
        ({ dev, manifest }) =>
          !dev &&
          Option.exists(manifest, ({ events }) => Array.contains(events, APP_MENTIONED_EVENT)),
      ),
      ({ installId, name, iconUrl, slug }): MentionPinnedItem => ({
        id: installId,
        type: "app",
        text: name,
        imageUrl: iconUrl,
        subtitle: m.integration_blocks_mention_subtitle(),
        keywords: [slug],
      }),
    ),
  );
