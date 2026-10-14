import type { QueryResultType } from "@reintersect/database/zero";
import type { SessionCtx } from "#helpers/index";
import { CUSTOM_EMOJI_NAME_PATTERN } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { isMember, PaginationDir, paginate } from "#helpers/index";
import { ilikeContains, SearchTermSchema } from "#helpers/search";

const CustomEmojiFilterArgs = Schema.Struct({
  teamId: Schema.NullOr(Schema.String),
  search: Schema.optional(SearchTermSchema),
});

const CreatedAtStart = Schema.NullOr(
  Schema.Struct({ id: Schema.String, createdAt: Schema.Number }),
);

const CustomEmojiPageArgs = Schema.extend(
  CustomEmojiFilterArgs,
  Schema.Struct({ limit: Schema.Number, dir: PaginationDir, start: CreatedAtStart }),
);

const CustomEmojiRowArgs = Schema.extend(
  CustomEmojiFilterArgs,
  Schema.Struct({ id: Schema.String }),
);

const CustomEmojiByNameArgs = Schema.Struct({
  name: Schema.String.pipe(Schema.pattern(CUSTOM_EMOJI_NAME_PATTERN)),
});

type CustomEmojiFilter = typeof CustomEmojiFilterArgs.Type;

const organizationEmoji = (ctx: SessionCtx) =>
  builder.customEmoji
    .where("organizationId", "=", ctx.orgId)
    .whereExists(
      "organization",
      (organization) =>
        organization
          .where("id", "=", ctx.orgId)
          .whereExists("members", isMember(ctx), { scalar: true }),
      { scalar: true },
    );

const listedEmoji = (ctx: SessionCtx, { teamId, search }: CustomEmojiFilter) => {
  const active = organizationEmoji(ctx).where("deletedAt", "IS", null);
  const scoped =
    teamId === null ? active.where("teamId", "IS", null) : active.where("teamId", "=", teamId);
  const pattern = ilikeContains(search ?? "");
  const matching =
    search === undefined
      ? scoped
      : scoped.where(({ cmp, exists, or }) =>
          or(
            cmp("name", "ILIKE", pattern),
            exists("aliases", (alias) => alias.where("name", "ILIKE", pattern)),
          ),
        );

  return matching
    .related("aliases", (alias) => alias.orderBy("createdAt", "asc"))
    .related("addedByMember", (member) => member.related("user"));
};

export const customEmojiQueries = {
  workspace: defineQuery(Schema.Struct({}), ({ ctx }) =>
    organizationEmoji(ctx)
      .related("aliases", (alias) => alias.orderBy("createdAt", "asc"))
      .related("addedByMember", (member) => member.related("user"))
      .orderBy("createdAt", "asc"),
  ),
  page: defineQuery(CustomEmojiPageArgs, ({ args: { limit, dir, start, ...filter }, ctx }) =>
    paginate(listedEmoji(ctx, filter), { limit, dir, start, orderBy: ["createdAt", "id"] }),
  ),
  row: defineQuery(CustomEmojiRowArgs, ({ args: { id, ...filter }, ctx }) =>
    listedEmoji(ctx, filter).where("id", "=", id).one(),
  ),
  byName: defineQuery(CustomEmojiByNameArgs, ({ args: { name }, ctx }) =>
    organizationEmoji(ctx)
      .where(({ cmp, exists, or }) =>
        or(
          cmp("activeName", "=", name),
          exists("aliases", (alias) => alias.where("name", "=", name)),
        ),
      )
      .one(),
  ),
};

export type CustomEmojiWorkspaceResult = QueryResultType<typeof customEmojiQueries.workspace>;
export type CustomEmojiRow = CustomEmojiWorkspaceResult[number];
export type CustomEmojiPageRow = QueryResultType<typeof customEmojiQueries.page>[number];
