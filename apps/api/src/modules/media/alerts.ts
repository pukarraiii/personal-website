import { MEDIA_POLICY } from "../../config/media.js";
import type { Clock } from "../../lib/clock.js";
import type { AlertSource } from "../insight/index.js";
import type { MediaService } from "./service.js";

/**
 * FR-DSH-05, FR-MED-10: warns when file storage is nearly full. The id is stable; `count` carries
 * the percent used, which the web app puts in its own words.
 */
export function storageAlertSource(media: MediaService, clock: Clock): AlertSource {
  return {
    permission: "media:manage",
    async collect() {
      const { usedBytes, limitBytes } = await media.storage();
      const percent = Math.floor((usedBytes * 100) / limitBytes);
      if (percent < MEDIA_POLICY.storageAlertPercent) return [];
      return [
        {
          id: "storage.near_limit",
          severity: percent >= 100 ? "error" : "warning",
          count: percent,
          since: clock.now(),
          latestAt: null,
        },
      ];
    },
  };
}
