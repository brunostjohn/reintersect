import { decodeReactionKey } from "@reintersect/effect/schema";
import { useOptionalCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
import {
  colourMapBackgroundStyle,
  colourMapEdgeColour,
  useEmojiColour,
} from "@reintersect/ui/useEmojiColour";
import { Match } from "effect";

interface ReactionColourOptions {
  key: string;
}

class ReactionColourStore {
  readonly #options: () => ReactionColourOptions;
  readonly #adapter = useOptionalCustomEmojiAdapter();
  readonly #key = $derived.by(() => decodeReactionKey(this.#options().key));
  readonly #unicodeEmoji = $derived(
    Match.value(this.#key).pipe(
      Match.tag("unicode", ({ emoji }) => emoji),
      Match.tag("custom", () => ""),
      Match.exhaustive,
    ),
  );
  readonly #customColourMap = $derived(
    Match.value(this.#key).pipe(
      Match.tag("unicode", () => undefined),
      Match.tag("custom", ({ customEmojiId }) => this.#adapter?.byId(customEmojiId)?.colourMap),
      Match.exhaustive,
    ),
  );
  readonly #unicodeColour;

  constructor(options: () => ReactionColourOptions) {
    this.#options = options;
    this.#unicodeColour = useEmojiColour(() => ({ emoji: this.#unicodeEmoji }));
  }

  get backgroundStyle() {
    return Match.value(this.#key).pipe(
      Match.tag("unicode", () => this.#unicodeColour.backgroundStyle),
      Match.tag("custom", () => colourMapBackgroundStyle(this.#customColourMap)),
      Match.exhaustive,
    );
  }

  get edgeColour() {
    return Match.value(this.#key).pipe(
      Match.tag("unicode", () => this.#unicodeColour.edgeColour),
      Match.tag("custom", () => colourMapEdgeColour(this.#customColourMap)),
      Match.exhaustive,
    );
  }
}

export const useReactionColour = (options: () => ReactionColourOptions) =>
  new ReactionColourStore(options);
