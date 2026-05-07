// Persistence layer backed by chrome.storage.sync.
//
// Storage shape:
//   pages    — Page[]   : ordered list of pages, each owning its own tiles.
//   settings — Settings : UI preferences (theme, tile size, background).
//   tiles    — Tile[]   : LEGACY single-list shape; only consulted during
//                          the one-shot migration in getPages().

const PAGES_KEY = "pages";
const LEGACY_TILES_KEY = "tiles";
const SETTINGS_KEY = "settings";

/** @typedef {{ id: string, url: string, title: string }} Tile */
/** @typedef {{ id: string, name: string, tiles: Tile[] }} Page */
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

function generateId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/* ------------------------- Pages ------------------------- */

/**
 * Read the page list. Migrates the legacy flat tiles[] key into a
 * single "Home" page on first run so existing users keep their data.
 * @returns {Promise<Page[]>}
 */
export async function getPages() {
  const data = await chrome.storage.sync.get([PAGES_KEY, LEGACY_TILES_KEY]);
  if (Array.isArray(data[PAGES_KEY]) && data[PAGES_KEY].length > 0) {
    return data[PAGES_KEY];
  }
  const legacyTiles = Array.isArray(data[LEGACY_TILES_KEY])
    ? data[LEGACY_TILES_KEY]
    : [];
  const initial = [{ id: generateId(), name: "Home", tiles: legacyTiles }];
  await chrome.storage.sync.set({ [PAGES_KEY]: initial });
  if (LEGACY_TILES_KEY in data) {
    await chrome.storage.sync.remove(LEGACY_TILES_KEY);
  }
  return initial;
}

/** @param {Page[]} pages */
export async function savePages(pages) {
  await chrome.storage.sync.set({ [PAGES_KEY]: pages });
}

/** @param {(pages: Page[]) => void} callback */
export function onPagesChanged(callback) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync" || !changes[PAGES_KEY]) return;
    const next = changes[PAGES_KEY].newValue;
    callback(Array.isArray(next) ? next : []);
  });
}

/**
 * @param {string} name
 * @returns {Promise<Page>} — the created page.
 */
export async function addPage(name) {
  const pages = await getPages();
  const page = { id: generateId(), name, tiles: [] };
  await savePages([...pages, page]);
  return page;
}

/**
 * Remove a page. The last remaining page is never removed; callers
 * should disable the corresponding UI control when only one page is left.
 * @param {string} id
 */
export async function removePage(id) {
  const pages = await getPages();
  if (pages.length <= 1) return;
  await savePages(pages.filter((p) => p.id !== id));
}

/**
 * @param {string} id
 * @param {string} name
 */
export async function renamePage(id, name) {
  const pages = await getPages();
  await savePages(pages.map((p) => (p.id === id ? { ...p, name } : p)));
}

/* --------------------- Tiles within a page --------------------- */

/**
 * @param {string} pageId
 * @param {Tile} tile
 */
export async function addTile(pageId, tile) {
  await mutatePage(pageId, (page) => ({
    ...page,
    tiles: [...page.tiles, tile],
  }));
}

/**
 * @param {string} pageId
 * @param {string} tileId
 */
export async function removeTile(pageId, tileId) {
  await mutatePage(pageId, (page) => ({
    ...page,
    tiles: page.tiles.filter((t) => t.id !== tileId),
  }));
}

/**
 * @param {string} pageId
 * @param {string} tileId
 * @param {Partial<Omit<Tile, "id">>} patch
 */
export async function updateTile(pageId, tileId, patch) {
  await mutatePage(pageId, (page) => ({
    ...page,
    tiles: page.tiles.map((t) => (t.id === tileId ? { ...t, ...patch } : t)),
  }));
}

/**
 * Replace the tile list of a single page (used by drag-and-drop reorder
 * and by bookmark import for batch appends).
 * @param {string} pageId
 * @param {Tile[]} tiles
 */
export async function setPageTiles(pageId, tiles) {
  await mutatePage(pageId, (page) => ({ ...page, tiles }));
}

/**
 * @param {string} pageId
 * @param {(page: Page) => Page} fn
 */
async function mutatePage(pageId, fn) {
  const pages = await getPages();
  await savePages(pages.map((p) => (p.id === pageId ? fn(p) : p)));
}

/* ------------------------- Settings ------------------------- */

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
