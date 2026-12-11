import type { DocumentPickerAsset } from "expo-document-picker";
export async function scanImageData(
  asset: DocumentPickerAsset,
): Promise<string> {
  const file = asset.file ?? (await (await fetch(asset.uri)).blob());
  if (file.size > 12000000)
    throw new Error("Choose a PNG, JPEG or WebP image smaller than 12 MB.");
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
    throw new Error("Choose a PNG, JPEG or WebP image.");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () =>
      reject(new Error("The selected image could not be read."));
    reader.readAsDataURL(file);
  });
}
