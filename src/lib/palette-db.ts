export type PaletteColor = { hex: string; note: string; date: string };
export type Collection = { id: string; name: string; colors: PaletteColor[]; spotifyTrackId?: string };

export const firstCollection: Collection = { id: "original", name: "Моя коллекция", colors: [] };

const demoColors = new Set([
  "#FF786F", "#F8AB67", "#F1D48A", "#A6CA91",
  "#6AB7B2", "#769BDF", "#9483D9", "#C981B6",
]);

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("colors-studio", 4);
    request.onupgradeneeded = event => {
      const database = request.result;
      const store = event.oldVersion ? request.transaction!.objectStore("palette") : database.createObjectStore("palette");
      const previous = store.get("colors");
      previous.onsuccess = () => {
        const saved: (string | PaletteColor)[] = previous.result ?? [];
        const colors = saved
          .filter(color => event.oldVersion !== 1 || typeof color !== "string" || !demoColors.has(color))
          .map(color => typeof color === "string" ? { hex: color, note: "", date: "" } : color);
        store.put([{ ...firstCollection, colors }], "collections");
      };
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readCollections(): Promise<Collection[]> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction("palette").objectStore("palette").get("collections");
      request.onsuccess = () => resolve(request.result ?? [firstCollection]);
      request.onerror = () => reject(request.error);
    });
  } finally {
    database.close();
  }
}

export async function saveCollection(id: string, update: (collection: Collection) => Collection, create?: Collection, photo?: Blob): Promise<Collection> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction("palette", "readwrite");
      const store = transaction.objectStore("palette");
      const request = store.get("collections");
      let result: Collection;
      request.onsuccess = () => {
        const collections: Collection[] = request.result ?? [firstCollection];
        const existing = collections.find(collection => collection.id === id);
        if (!existing && !create) {
          transaction.abort();
          return;
        }
        result = existing ? update(existing) : create!;
        if (!existing && photo) store.put(photo, photoKey(id));
        store.put(existing ? collections.map(collection => collection.id === id ? result : collection) : [result, ...collections], "collections");
      };
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

const photoKey = (id: string) => "photo:" + id;

export async function deleteCollection(id: string): Promise<{ collections: Collection[]; next: Collection }> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction("palette", "readwrite");
      const store = transaction.objectStore("palette");
      const request = store.get("collections");
      let result: { collections: Collection[]; next: Collection };
      request.onsuccess = () => {
        const previous: Collection[] = request.result ?? [firstCollection];
        const index = previous.findIndex(collection => collection.id === id);
        const collections = previous.filter(collection => collection.id !== id);
        if (!collections.length) collections.push({ ...firstCollection, id: crypto.randomUUID() });
        result = { collections, next: collections[index] ?? collections[0] };
        store.delete(photoKey(id));
        store.put(collections, "collections");
      };
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export async function readCollectionPhoto(id: string): Promise<Blob | undefined> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction("palette").objectStore("palette").get(photoKey(id));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    database.close();
  }
}

export async function saveCollectionPhoto(id: string, photo: Blob): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction("palette", "readwrite");
      const store = transaction.objectStore("palette");
      const request = store.get("collections");
      request.onsuccess = () => {
        const collections: Collection[] = request.result ?? [firstCollection];
        if (collections.some(collection => collection.id === id)) store.put(photo, photoKey(id));
        else transaction.abort();
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}
