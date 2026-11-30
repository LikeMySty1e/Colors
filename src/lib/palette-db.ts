export type PaletteColor = {
  hex: string;
  note: string;
  date: string;
};

type PaletteChange =
  | { type: "add" | "remove"; hex: string }
  | { type: "details"; color: PaletteColor };

const demoColors = new Set([
  "#FF786F", "#F8AB67", "#F1D48A", "#A6CA91",
  "#6AB7B2", "#769BDF", "#9483D9", "#C981B6",
]);

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("colors-studio", 3);
    request.onupgradeneeded = event => {
      if (event.oldVersion === 0) {
        request.result.createObjectStore("palette");
        return;
      }
      const store = request.transaction!.objectStore("palette");
      const saved = store.get("colors");
      saved.onsuccess = () => {
        const previous: string[] = saved.result ?? [];
        const colors = previous
          .filter(hex => event.oldVersion !== 1 || !demoColors.has(hex))
          .map(hex => ({ hex, note: "", date: "" }));
        store.put(colors, "colors");
      };
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readPalette(): Promise<PaletteColor[]> {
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

export async function changePalette(change: PaletteChange): Promise<PaletteColor[]> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction("palette", "readwrite");
      const store = transaction.objectStore("palette");
      const request = store.get("colors");
      let colors: PaletteColor[];
      request.onsuccess = () => {
        const current: PaletteColor[] = request.result ?? [];
        switch (change.type) {
          case "add":
            colors = current.some(color => color.hex === change.hex)
              ? current
              : [...current, { hex: change.hex, note: "", date: "" }];
            break;
          case "remove":
            colors = current.filter(color => color.hex !== change.hex);
            break;
          case "details":
            colors = current.map(color => color.hex === change.color.hex ? change.color : color);
            break;
        }
        store.put(colors, "colors");
      };
      transaction.oncomplete = () => resolve(colors);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}
