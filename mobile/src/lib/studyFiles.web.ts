import type { DocumentPickerAsset } from "expo-document-picker";
const DB = "vitbuddy-study-files";
async function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("files");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("File storage is unavailable."));
  });
}
export async function saveFile(asset: DocumentPickerAsset, key: string) {
  const file = asset.file ?? (await (await fetch(asset.uri)).blob());
  const connection = await db();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = connection.transaction("files", "readwrite");
      tx.objectStore("files").put(file, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(new Error("Not enough space to save this file."));
      tx.onabort = () => reject(new Error("File saving was interrupted."));
    });
  } finally {
    connection.close();
  }
  return key;
}
export async function removeFile(key: string) {
  const connection = await db();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = connection.transaction("files", "readwrite");
      tx.objectStore("files").delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    connection.close();
  }
}
export async function fileURL(key: string) {
  const connection = await db();
  try {
    return await new Promise<string>((resolve, reject) => {
      const request = connection
        .transaction("files")
        .objectStore("files")
        .get(key);
      request.onsuccess = () =>
        request.result
          ? resolve(URL.createObjectURL(request.result))
          : reject(new Error("This file is no longer on this device."));
      request.onerror = () => reject(request.error);
    });
  } finally {
    connection.close();
  }
}
export function releaseURL(url: string) {
  URL.revokeObjectURL(url);
}
export async function readPicked(asset: DocumentPickerAsset) {
  return asset.file ? asset.file.text() : (await fetch(asset.uri)).text();
}
export async function exportText(text: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "vitbuddy-ffcs.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function previewFile(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}
