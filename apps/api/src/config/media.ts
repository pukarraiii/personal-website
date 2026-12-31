// Every media number the SRS marks (proposed) lives here (FR-MED-02, FR-MED-06, FR-MED-10, OI-04).
export const MEDIA_POLICY = {
  /** FR-MED-02 (proposed): the largest image or SVG, in bytes. */
  imageMaxBytes: 10 * 1024 * 1024,
  /** FR-MED-02 (proposed): the largest document, in bytes. */
  documentMaxBytes: 15 * 1024 * 1024,
  /** A picture with more pixels than this is refused before it is decoded in full (decompression bombs). */
  maxPixels: 40_000_000,
  /** FR-MED-06: widths of the WebP copies made for different screens (never larger than the original). */
  variantWidths: [320, 640, 960, 1280, 1920],
  webpQuality: 80,
  /** How many uploads are processed at the same moment on the one small server. */
  concurrency: 2,
  /** FR-MED-10: the storage allowance in bytes. A placeholder until the hosting plan is confirmed (OI-04). */
  storageLimitBytes: 1024 * 1024 * 1024,
  /** FR-DSH-05 (proposed): the Overview warns when storage is this percent full. */
  storageAlertPercent: 80,
  /** Uploads one person may start per minute from one address. */
  uploadsPerMinute: 30,
  /** SVG limits: more than this is refused rather than parsed. */
  svgMaxElements: 20_000,
  svgMaxDepth: 64,
} as const;
