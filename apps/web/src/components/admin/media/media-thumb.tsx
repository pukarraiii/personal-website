import { messages } from "../../../lib/i18n/messages";
import { displayName, type MediaItem } from "../../../lib/media";

/** A small picture for lists. The name beside it says what it is, so the image itself is decoration. */
export function MediaThumb({ item }: { item: MediaItem }) {
  return (
    <span className="tp-media-thumb">
      {item.thumbUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- files come from the storage provider
        <img src={item.thumbUrl} alt="" loading="lazy" />
      ) : (
        <span>{messages.media.kindName[item.kind] ?? displayName(item)}</span>
      )}
    </span>
  );
}
