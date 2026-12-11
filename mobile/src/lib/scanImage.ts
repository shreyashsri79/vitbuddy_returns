import type { DocumentPickerAsset } from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as FileSystem from "expo-file-system/legacy";
export async function scanImageData(asset: DocumentPickerAsset) {
  if ((asset.size ?? 0) > 12000000)
    throw new Error("Choose a PNG, JPEG or WebP image smaller than 12 MB.");
  const type =
    asset.mimeType ??
    (/\.png$/i.test(asset.name)
      ? "image/png"
      : /\.webp$/i.test(asset.name)
        ? "image/webp"
        : "image/jpeg");
  if (!["image/png", "image/jpeg", "image/webp"].includes(type))
    throw new Error("Choose a PNG, JPEG or WebP image.");

  if (asset.uri.startsWith("content://")) {
    // Read only the document explicitly granted by Android's system picker.
    // Legacy copy supports content providers without treating their URI as a
    // filesystem path, and its cache directory is scoped to this Expo project.
    if (!FileSystem.cacheDirectory)
      throw new Error("The selected image could not be read.");
    const temporaryUri = `${FileSystem.cacheDirectory}timetable-scan-${Date.now()}-${Math.random().toString(36).slice(2)}.image`;
    try {
      await FileSystem.copyAsync({ from: asset.uri, to: temporaryUri });
      const info = await FileSystem.getInfoAsync(temporaryUri);
      if (!info.exists || info.isDirectory)
        throw new Error("The selected image could not be read.");
      if (info.size > 12000000)
        throw new Error("Choose a PNG, JPEG or WebP image smaller than 12 MB.");
      const data = await FileSystem.readAsStringAsync(temporaryUri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      return `data:${type};base64,${data}`;
    } finally {
      // Never delete the original document or mask a successful read/error
      // with a temporary-cache cleanup failure.
      await FileSystem.deleteAsync(temporaryUri, { idempotent: true }).catch(
        () => {},
      );
    }
  }

  const file = new File(asset.uri);
  try {
    if (file.size > 12000000)
      throw new Error("Choose a PNG, JPEG or WebP image smaller than 12 MB.");
    return `data:${type};base64,${await file.base64()}`;
  } finally {
    // iOS still uses the picker's temporary copy.
    if (file.uri.startsWith(Paths.cache.uri)) {
      try {
        file.delete();
      } catch {
        // The OS can clean its cache later; do not discard a successful scan.
      }
    }
  }
}
