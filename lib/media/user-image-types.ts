/** Image types users may upload; client-safe (the processing lives in lib/media/user-image.ts). */
export const USER_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
] as const;

export type UserImageType = (typeof USER_IMAGE_TYPES)[number];

export function isUserImageType(type: string): type is UserImageType {
  return USER_IMAGE_TYPES.some((allowed) => allowed === type);
}
