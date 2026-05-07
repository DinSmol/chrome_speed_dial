// Persistence layer for tiles, backed by chrome.storage.sync.
// A single key holds the entire array; sync quotas are generous enough
// for the MVP (8 KB per item, 100 KB total).

const TILES_KEY = "tiles";

/** @typedef {{ id: string, url: string, title: string }} Tile */

/** @returns {Promise<Tile[]>} */
export async function getTiles() {
  const result = await chrome.storage.sync.get(TILES_KEY);
  const tiles = result[TILES_KEY];
  return Array.isArray(tiles) ? tiles : [];
}

/** @param {Tile[]} tiles */
export async function saveTiles(tiles) {
  await chrome.storage.sync.set({ [TILES_KEY]: tiles });
}

/** @param {Tile} tile */
export async function addTile(tile) {
  const tiles = await getTiles();
  tiles.push(tile);
  await saveTiles(tiles);
}

/** @param {string} id */
export async function removeTile(id) {
  const tiles = await getTiles();
  await saveTiles(tiles.filter((tile) => tile.id !== id));
}

/**
 * Subscribe to external tile mutations (e.g. another tab editing the list).
 * @param {(tiles: Tile[]) => void} callback
 */
export function onTilesChanged(callback) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync" || !changes[TILES_KEY]) return;
    const next = changes[TILES_KEY].newValue;
    callback(Array.isArray(next) ? next : []);
  });
}
