// Non-sensitive: the API's public address (NEXT_PUBLIC_ values reach the browser by design).
export const API_BASE_URL = process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:4000";
export const API_PREFIX = "/api/v1";
