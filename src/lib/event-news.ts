/**
 * 活動消息 is the storefront name for the staff-only CommunityPost board
 * (formerly 社群看板). The tables and /api/admin/community stay as they are.
 */
export const EVENT_NEWS_LABEL = "活動消息";
export const EVENT_NEWS_HREF = "/events";
export const EVENT_NEWS_LEGACY_HREF = "/community";
export const EVENT_NEWS_ADMIN_HREF = "/admin/community";
export const EVENT_NEWS_PHOTO_ALT = "活動照片";
export const EVENT_NEWS_PHOTO_MAX = 8;
/** Vercel rejects function request bodies over 4.5MB before the route runs. */
export const EVENT_NEWS_REQUEST_MAX_BYTES = 4_000_000;
export const EVENT_NEWS_TOO_LARGE_ERROR =
  "照片總大小超過上限（約 4MB）。請減少這則消息的照片數量，或改用較小的照片。";
