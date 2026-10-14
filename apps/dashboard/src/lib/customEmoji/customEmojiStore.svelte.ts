import type {
  CustomEmojiAdapter,
  CustomEmojiPickSurface,
  CustomEmojiRecord,
  CustomEmojiSource,
} from "@reintersect/tiptap-svelte";
import type {
  CustomEmojiCircle,
  CustomEmojiRow,
  CustomEmojiStoreOptions,
  WorkspaceEmojiSource,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { EmojiColourMapSchema } from "@reintersect/effect/emojiColours";
import { queries } from "@reintersect/zero";
import { Array, Option, Schema } from "effect";
import { buildAvatarSrcset, buildEmojiSrcset } from "$lib/attachments/imageSources";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useZeroQuery } from "$lib/components/zero";
import { useOrgPermissions } from "$lib/hooks/useOrgPermissions.svelte";
import { wrapApollo } from "$lib/utils";

type ImageResolver = CustomEmojiAdapter["imageResolver"];

const MANAGER_ROLES = ["owner", "admin"] as const;

const WORKSPACE_EMOJI_SETTINGS_HREF = "/settings/workspace/emoji";

const toRecord = (row: CustomEmojiRow, resolveImage: ImageResolver): CustomEmojiRecord => ({
  id: row.id,
  name: row.name,
  aliases: Array.map(row.aliases, ({ name }) => name),
  teamId: row.teamId ?? null,
  src: resolveImage(row.image),
  srcset: buildEmojiSrcset({ image: row.image, imageTransformedAt: row.imageTransformedAt }),
  animated: row.imageAnimated ?? false,
  colourMap: Option.getOrNull(Schema.decodeUnknownOption(EmojiColourMapSchema)(row.colourMap)),
  meaning: row.meaning ?? null,
  caption: row.caption ?? null,
  addedByMemberId: row.addedByMemberId ?? null,
  createdAt: row.createdAt,
  deletedAt: row.deletedAt ?? null,
});

const isManagerRole = (role: string | undefined) =>
  Array.some(MANAGER_ROLES, (managerRole) => managerRole === role);

export class CustomEmojiStore implements CustomEmojiAdapter {
  readonly #options: () => CustomEmojiStoreOptions;
  readonly #auth = useAuthContext();
  readonly #orgPermissions = useOrgPermissions();
  readonly #emojiQuery = useZeroQuery(() => queries.customEmoji.workspace({}));
  readonly #orgQuery = useZeroQuery(() => queries.orgs.current());

  readonly #all = $derived(
    Array.map(this.#emojiQuery.current ?? [], (row) => toRecord(row, this.imageResolver)),
  );
  readonly #byId = $derived(
    new Map(Array.map(this.#all, (record) => [record.id, record] as const)),
  );
  readonly #addedBy = $derived(
    new Map(
      Array.filterMap(this.#emojiQuery.current ?? [], ({ id, addedByMember }) =>
        Option.map(Option.fromNullable(addedByMember?.user), (user) => [id, user] as const),
      ),
    ),
  );

  readonly #circles = $derived.by(() =>
    Array.filterMap(this.#options().circles, (membership) =>
      Option.map(
        Option.fromNullable(membership.team),
        (team): CustomEmojiCircle => ({
          id: team.id,
          name: team.name,
          slug: team.slug,
          emoji: team.emoji ?? null,
          role: membership.role,
        }),
      ),
    ),
  );
  readonly #circleById = $derived(
    new Map(Array.map(this.#circles, (circle) => [circle.id, circle] as const)),
  );

  readonly #offered = $derived(
    Array.filter(
      this.#all,
      (record) =>
        record.deletedAt === null &&
        (record.teamId === null || this.#circleById.has(record.teamId)),
    ),
  );
  readonly #offeredByName = $derived(
    new Map(
      Array.flatMap(this.#offered, (record) =>
        Array.map([record.name, ...record.aliases], (name) => [name, record] as const),
      ),
    ),
  );

  readonly #workspace = $derived.by((): WorkspaceEmojiSource => {
    const organization = this.#orgQuery.current;

    return {
      kind: "workspace",
      orgId: organization?.id,
      name: organization?.name ?? m.common_labels_workspace(),
      logoSrc: this.imageResolver(organization?.logo),
      logoSrcset: buildAvatarSrcset({
        image: organization?.logo,
        imageTransformedAt: organization?.imageTransformedAt,
      }),
    };
  });

  readonly imageResolver: ImageResolver = wrapApollo;
  readonly imageSrcsetResolver = buildAvatarSrcset;
  onPicked?: (record: CustomEmojiRecord, surface: CustomEmojiPickSurface) => void;

  constructor(options: () => CustomEmojiStoreOptions) {
    this.#options = options;
  }

  get loading() {
    return this.#emojiQuery.loading;
  }

  get error() {
    return this.#emojiQuery.error;
  }

  refetch() {
    this.#emojiQuery.refetch();
  }

  get all() {
    return this.#all;
  }

  get offered() {
    return this.#offered;
  }

  get circles() {
    return this.#circles;
  }

  get workspace() {
    return this.#workspace;
  }

  byId = (id: string) => this.#byId.get(id);

  addedBy = (id: string) => this.#addedBy.get(id);

  byName = (name: string) => this.#offeredByName.get(name);

  circleById = (teamId: string) => this.#circleById.get(teamId);

  forTeam = (teamId: string | null) =>
    Array.filter(this.#all, (record) => record.deletedAt === null && record.teamId === teamId);

  canManage = (record: CustomEmojiRecord) =>
    record.addedByMemberId === this.#auth.memberId ||
    Option.match(Option.fromNullable(record.teamId), {
      onNone: () => this.#orgPermissions.hasRole(MANAGER_ROLES),
      onSome: (teamId) => isManagerRole(this.#circleById.get(teamId)?.role),
    });

  manageHref = (record: CustomEmojiRecord) => {
    if (!this.canManage(record)) return undefined;

    return Option.match(Option.fromNullable(record.teamId), {
      onNone: () => WORKSPACE_EMOJI_SETTINGS_HREF,
      onSome: (teamId) =>
        Option.getOrUndefined(
          Option.map(
            Option.fromNullable(this.#circleById.get(teamId)),
            (circle) => `/settings/circle/${circle.slug}/emoji`,
          ),
        ),
    });
  };

  sourceOf = (record: CustomEmojiRecord): CustomEmojiSource =>
    Option.match(Option.fromNullable(record.teamId), {
      onNone: () => this.#workspace,
      onSome: (teamId): CustomEmojiSource => {
        const circle = this.#circleById.get(teamId);

        return {
          kind: "circle",
          teamId,
          name: circle?.name ?? m.common_labels_circle(),
          emoji: circle?.emoji ?? null,
        };
      },
    });
}
