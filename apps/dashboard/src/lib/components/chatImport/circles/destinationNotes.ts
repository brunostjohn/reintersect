import type { DraftCircle, ExistingCircle } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option } from "effect";
import { draftChannelLabel } from "./channelKind";
import { sourceNames } from "./circlePrivacy";

const matchReason = (circle: DraftCircle, name: string) =>
  Option.flatMap(
    Option.filter(
      Option.fromNullable(circle.notes),
      ({ matchTeamId }) => matchTeamId === circle.existingTeamId,
    ),
    ({ matchSource }) =>
      Match.value(matchSource).pipe(
        Match.when("connected", () =>
          Option.some(m.chat_import_destination_reason_connected({ circle: name })),
        ),
        Match.when("previousImport", () =>
          Option.some(m.chat_import_destination_reason_previous_import({ circle: name })),
        ),
        Match.when("name", () =>
          Option.some(m.chat_import_destination_reason_name({ circle: name })),
        ),
        Match.when("similar", () =>
          Option.some(m.chat_import_destination_reason_similar({ circle: name })),
        ),
        Match.orElse(() => Option.none<string>()),
      ),
  );

const passedOverNote = (circle: DraftCircle) =>
  Option.map(Option.fromNullable(circle.notes?.passedOver), ({ name, reason }) =>
    reason === "postsOnly"
      ? m.chat_import_destination_passed_posts_only({ circle: name })
      : m.chat_import_destination_passed_would_widen({ circle: name }),
  );

export const destinationNotes = (
  circle: DraftCircle,
  destination: Option.Option<ExistingCircle>,
): readonly string[] =>
  Option.match(destination, {
    onNone: () => Option.toArray(passedOverNote(circle)),
    onSome: ({ name, kind, visibility, joined }) => {
      const privateNames = Array.map(circle.privateSources, draftChannelLabel);
      const publicSources = circle.channels.length + circle.folds.length - privateNames.length;

      return Array.getSomes([
        matchReason(circle, name),
        Option.some(
          kind === "posts" &&
            Array.some(circle.channels, ({ proposedKind }) => proposedKind !== "posts")
            ? m.chat_import_destination_posts_only({ circle: name })
            : m.chat_import_destination_interleaved(),
        ),
        Option.liftPredicate(
          m.chat_import_destination_private_sources({
            circle: name,
            channels: sourceNames({
              names: privateNames,
              more: (count) => m.chat_import_private_sources_more({ count }),
            }),
          }),
          () => visibility === "private" && privateNames.length > 0,
        ),
        Option.liftPredicate(
          m.chat_import_destination_stays_private({ circle: name }),
          () => visibility === "private" && publicSources > 0,
        ),
        Option.liftPredicate(m.chat_import_destination_not_member({ circle: name }), () => !joined),
      ]);
    },
  });

export const pickableCircles = (circle: DraftCircle, existing: readonly ExistingCircle[]) =>
  Array.filter(
    existing,
    ({ visibility }) => visibility === "private" || circle.privateSources.length === 0,
  );
