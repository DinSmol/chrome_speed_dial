// Persistence layer backed by chrome.storage.sync. Tiles and user
// settings live under separate keys so each can be loaded and updated
// independently. Sync quotas (8 KB per item, 100 KB total) are well
// above the MVP's needs.

const TILES_KEY = "tiles";
const SETTINGS_KEY = "settings";

/** @typedef {{ id: string, url: string, title: string }} Tile */
/**
 * @typedef {{
 *   tileSize: "small" | "medium" | "large",
 *   theme: "auto" | "light" | "dark",
 *   backgroundUrl: string,
 * }} Settings
 */

/** @type {Settings} */
const DEFAULT_SETTINGS = {
  tileSize: "medium",
  theme: "auto",
  backgroundUrl: "",
};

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
 * @param {string} id
 * @param {Partial<Omit<Tile, "id">>} patch
 */
export async function updateTile(id, patch) {
  const tiles = await getTiles();
  await saveTiles(
    tiles.map((tile) => (tile.id === id ? { ...tile, ...patch } : tile)),
  );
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

/** @returns {Promise<Settings>} */
export async function getSettings() {
  const result = await chrome.storage.sync.get(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(result[SETTINGS_KEY] ?? {}) };
}

/** @param {Partial<Settings>} partial */
export async function updateSettings(partial) {
  const current = await getSettings();
  await chrome.storage.sync.set({
    [SETTINGS_KEY]: { ...current, ...partial },
  });
}

/** @param {(settings: Settings) => void} callback */
export function onSettingsChanged(callback) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync" || !changes[SETTINGS_KEY]) return;
    const next = changes[SETTINGS_KEY].newValue ?? {};
    callback({ ...DEFAULT_SETTINGS, ...next });
  });
}
