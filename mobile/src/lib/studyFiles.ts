import type { DocumentPickerAsset } from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
export async function saveFile(asset: DocumentPickerAsset, key: string) {
  const dir = new Directory(Paths.document, "study");
  await dir.create({ idempotent: true, intermediates: true });
  const extension =
    asset.mimeType === "application/pdf"
      ? "pdf"
      : asset.mimeType === "image/png"
        ? "png"
        : asset.mimeType === "image/webp"
          ? "webp"
          : "jpg";
  const target = new File(dir, `${key}.${extension}`);
  await new File(asset.uri).copy(target);
  return target.uri;
}
export async function removeFile(key: string) {
  const file = new File(key);
  if (file.exists) await file.delete();
}
export async function fileURL(key: string) {
  if (!new File(key).exists)
    throw new Error("This file is no longer on this device.");
  return key;
}
export function releaseURL(_url: string) {}
export async function readPicked(asset: DocumentPickerAsset) {
  return new File(asset.uri).text();
}
export async function exportText(text: string) {
  const file = new File(Paths.cache, "vitbuddy-ffcs.json");
  await file.write(text);
  if (!(await Sharing.isAvailableAsync()))
    throw new Error("Sharing is unavailable on this device.");
  await Sharing.shareAsync(file.uri, { mimeType: "application/json" });
}
export async function previewFile(url: string) {
  const file = new File(url);
  if (await file.canPreview()) await file.preview();
  else if (await Sharing.isAvailableAsync())
    await Sharing.shareAsync(file.uri, { mimeType: "application/pdf" });
  else throw new Error("No document viewer is available.");
}
