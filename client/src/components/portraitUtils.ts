import { API_BASE_URL } from "../config";

export const MAX_PORTRAIT_BYTES = 8 * 1024 * 1024;
const ALLOWED_IMAGE_MIME = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

export function toPortraitUrl(portraitPath: string | null | undefined, seed: string) {
  if (!portraitPath) {
    return `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(seed)}&backgroundColor=0B0D12`;
  }
  if (portraitPath.startsWith("http://") || portraitPath.startsWith("https://")) {
    return portraitPath;
  }
  if (portraitPath.startsWith("/uploads/")) {
    return `${API_BASE_URL}${portraitPath}`;
  }
  return `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(seed)}&backgroundColor=0B0D12`;
}

export function validatePortraitFile(file: File): string | null {
  if (!ALLOWED_IMAGE_MIME.has(file.type)) {
    return "Only jpg, png, and webp images are supported.";
  }
  if (file.size > MAX_PORTRAIT_BYTES) {
    return "Image exceeds the 8MB upload limit.";
  }
  return null;
}

