function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("colors-studio", 2);
    request.onupgradeneeded = event => {
      if (event.oldVersion === 0) {
        request.result.createObjectStore("palette");
        return;
      }
      const demoColors = new Set([
        "#FF786F", "#F8AB67", "#F1D48A", "#A6CA91",
        "#6AB7B2", "#769BDF", "#9483D9", "#C981B6",
      ]);
      const store = request.transaction!.objectStore("palette");
      const saved = store.get("colors");
      saved.onsuccess = () => {
        if (saved.result) store.put(saved.result.filter((color: string) => !demoColors.has(color)), "colors");
      };
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readPalette(): Promise<string[]> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction("palette").objectStore("palette").get("colors");
      request.onsuccess = () => resolve(request.result ?? []);
      request.onerror = () => reject(request.error);
    });
  } finally {
    database.close();
  }
}

export async function changePalette(color: string, remove = false): Promise<string[]> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction("palette", "readwrite");
      const store = transaction.objectStore("palette");
      const request = store.get("colors");
      let colors: string[];
      request.onsuccess = () => {
        const current: string[] = request.result ?? [];
        colors = remove ? current.filter(item => item !== color) : [...new Set([...current, color])];
        store.put(colors, "colors");
      };
      transaction.oncomplete = () => resolve(colors);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}
