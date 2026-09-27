import type { DerivedWebPageParts } from "#webPages/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { webPageSections } from "#webPages/sections";

export const deriveWebPageParts = Effect.fn("webPages.deriveParts")(function* (webPageId: string) {
  const db = yield* PrismaService;

  const derived = yield* db.$transaction(
    Effect.gen(function* () {
      const content = yield* db.webPageContent
        .findUnique({ where: { webPageId }, select: { text: true, version: true } })
        .pipe(Effect.map(Option.fromNullable));

      yield* db.webPageContentPart.deleteMany({ where: { webPageId } });

      if (Option.isNone(content)) return Option.none<DerivedWebPageParts>();

      const { text, version } = content.value;
      const sections = webPageSections(text);

      yield* db.webPageContentPart.createMany({
        data: Array.map(sections, (section) => ({ webPageId, version, ...section })),
      });
      yield* db.webPageContent.update({
        where: { webPageId },
        data: { partCount: sections.length },
      });

      return Option.some<DerivedWebPageParts>({ version, sections });
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "web_page.id": webPageId,
    "web_page.parts": Option.match(derived, {
      onNone: () => 0,
      onSome: ({ sections }) => sections.length,
    }),
  });

  return derived;
});
