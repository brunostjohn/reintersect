import type { CustomEmojiProps, ReferenceProps, VideoMomentProps, VideoProps } from "./embedTypes";
import { node } from "./component";

/**
 * Embeds an uploaded video.
 *
 * @remarks Reintersect fills the title, size, type, duration, and aspect ratio from the asset.
 */
export const Video = (props: VideoProps) => node("video", props);

/**
 * Links to a timestamp within an uploaded video.
 *
 * @example
 * ```tsx
 * <VideoMoment assetId={videoId} timeMs={42_000} label="Demo" />
 * ```
 */
export const VideoMoment = (props: VideoMomentProps) => node("videoMoment", props);

/**
 * Inserts a workspace custom emoji.
 *
 * @example
 * ```tsx
 * <CustomEmoji id={emojiId} name="shipit" />
 * ```
 */
export const CustomEmoji = (props: CustomEmojiProps) => node("customEmoji", props);

/**
 * References an object from a connected provider or an installed app.
 *
 * @remarks `display` chooses an inline chip (the default), a block card, or a plain link whose
 * text is the title or URL.
 *
 * @example
 * ```tsx
 * <Reference provider="integration" identifier="app-id:ticket:42" url="https://tickets.example/42" />
 * ```
 */
export const Reference = (props: ReferenceProps) => node("reference", props);
