// What the media routes return, as the Dashboard uses it (FR-MED-*). The API owns the rules.
export interface MediaItem {
  id: string;
  kind: "IMAGE" | "VECTOR" | "DOCUMENT";
  mimeType: string;
  originalName: string;
  title: string | null;
  altText: string | null;
  decorative: boolean;
  caption: string | null;
  width: number | null;
  height: number | null;
  bytes: number;
  url: string;
  thumbUrl: string | null;
  readyForPublic: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MediaUsageRow {
  type: "content" | "setting";
  id: string;
  label: string;
  contentType?: string;
  state?: string;
}

export interface StorageInfo {
  usedBytes: number;
  limitBytes: number;
  remainingBytes: number;
  items: number;
}

export const MEDIA_PAGE_SIZE = 24;

/** "3.2 MB", "840 KB": for people, not for sorting. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

export const displayName = (item: Pick<MediaItem, "title" | "originalName">) =>
  item.title?.trim() || item.originalName;
