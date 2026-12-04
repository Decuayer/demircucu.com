/**
 * Owner key of a media file (`MediaFile.ownerKey`): the site's library uses this constant, a
 * user's uploads use the user's id. Content-hash deduplication is per owner key, so identical
 * bytes uploaded by two owners never share a row (MediaFile_owner_consistency CHECK).
 */
export const ADMIN_OWNER_KEY = "admin";
