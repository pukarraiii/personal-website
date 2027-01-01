import { format, messages } from "../../../lib/i18n/messages";
import { formatBytes, type StorageInfo } from "../../../lib/media";

const m = messages.media;

// FR-MED-10: how much file storage is used and how much is left, in words and as a meter.
export function StorageMeter({ storage }: { storage: StorageInfo }) {
  return (
    <section aria-labelledby="storage-title" className="tp-stack">
      <h2 id="storage-title" className="tp-subtitle">
        {m.storageTitle}
      </h2>
      <meter
        className="tp-meter"
        min={0}
        max={storage.limitBytes}
        value={Math.min(storage.usedBytes, storage.limitBytes)}
        aria-label={m.storageLabel}
      />
      <p className="tp-muted">
        {format(m.storageUsed, {
          used: formatBytes(storage.usedBytes),
          limit: formatBytes(storage.limitBytes),
          remaining: formatBytes(storage.remainingBytes),
        })}
      </p>
    </section>
  );
}
