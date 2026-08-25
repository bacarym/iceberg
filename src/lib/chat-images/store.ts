import type { StoredChatImage } from "./types";

const memory = new Map<string, StoredChatImage>();
const DB_NAME = "iceberg-chat-images";
const STORE_NAME = "images";

function canUseIndexedDb(): boolean {
  return typeof indexedDB !== "undefined" && typeof indexedDB.open === "function";
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function putChatImage(image: StoredChatImage): Promise<void> {
  memory.set(image.id, image);
  if (!canUseIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(image);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Memory already holds the image for this session.
  }
}

export async function getChatImage(
  id: string,
): Promise<StoredChatImage | null> {
  const cached = memory.get(id);
  if (cached) return cached;
  if (!canUseIndexedDb()) return null;
  try {
    const db = await openDb();
    const stored = await new Promise<StoredChatImage | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).get(id);
      request.onsuccess = () =>
        resolve((request.result as StoredChatImage | undefined) ?? null);
      request.onerror = () => reject(request.error);
    });
    if (stored) memory.set(id, stored);
    return stored;
  } catch {
    return null;
  }
}

export async function getChatImages(
  ids: string[],
): Promise<StoredChatImage[]> {
  const images: StoredChatImage[] = [];
  for (const id of ids) {
    const stored = await getChatImage(id);
    if (stored) images.push(stored);
  }
  return images;
}

export async function deleteChatImage(id: string): Promise<void> {
  memory.delete(id);
  if (!canUseIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore durable-store failures; memory is already cleared.
  }
}

export function resetChatImageStoreForTests(): void {
  memory.clear();
}
