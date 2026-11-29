const database = new Promise((resolve, reject) => {
  const request = indexedDB.open("subliminal-maker", 1);
  request.onupgradeneeded = () => request.result.createObjectStore("studio");
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
export async function restore() {
  const db = await database;
  return new Promise((resolve, reject) => {
    const read = db.transaction("studio").objectStore("studio").get("project");
    read.onsuccess = () => resolve(read.result);
    read.onerror = () => reject(read.error);
  });
}
export async function persist(project) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction("studio", "readwrite");
    tx.objectStore("studio").put(project, "project");
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
  });
}
