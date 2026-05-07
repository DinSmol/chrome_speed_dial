import {
  getTiles,
  addTile,
  removeTile,
  updateTile,
  saveTiles,
  onTilesChanged,
  getSettings,
  updateSettings,
  onSettingsChanged,
} from "./storage.js";
import { enableDragAndDrop } from "./dnd.js";
import { listFolders, readFolderUrls } from "./bookmarks.js";

const FAVICON_SIZE = 64;
const TILE_SIZES = ["small", "medium", "large"];
const THEMES = ["auto", "light", "dark"];

let currentTiles = [];
/** @type {import("./storage.js").Settings | null} */
let currentSettings = null;
/** @type {string | null} — id of the tile currently being edited, or null when adding. */
let editingTileId = null;
/** @type {string} — theme staged in the open settings dialog. */
let draftTheme = "auto";

const grid = document.getElementById("tile-grid");
const tileTemplate = document.getElementById("tile-template");
const emptyTemplate = document.getElementById("empty-template");
const addButton = document.getElementById("add-tile");
const dialog = document.getElementById("add-dialog");
const dialogTitle = document.getElementById("dialog-title");
const submitButton = document.getElementById("submit-add");
const form = document.getElementById("add-form");
const urlInput = document.getElementById("url-input");
const titleInput = document.getElementById("title-input");
const cancelButton = document.getElementById("cancel-add");
const sizeControl = document.getElementById("size-control");
const sizeButtons = sizeControl.querySelectorAll(".segmented__button");

const settingsDialog = document.getElementById("settings-dialog");
const settingsForm = document.getElementById("settings-form");
const openSettingsButton = document.getElementById("open-settings");
const cancelSettingsButton = document.getElementById("cancel-settings");
const themeControl = document.getElementById("theme-control");
const themeButtons = themeControl.querySelectorAll(".segmented__button");
const bgInput = document.getElementById("bg-input");

const importDialog = document.getElementById("import-dialog");
const openImportButton = document.getElementById("open-import");
const cancelImportButton = document.getElementById("cancel-import");
const bookmarkList = document.getElementById("bookmark-list");

/**
 * Normalize user input into an absolute URL. Prepends https:// when the
 * scheme is missing. Returns null when the input cannot be parsed.
 * @param {string} input
 * @returns {string | null}
 */
function normalizeUrl(input) {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** @param {string} url */
function faviconUrl(url) {
  const { hostname } = new URL(url);
  const params = new URLSearchParams({
    domain: hostname,
    sz: String(FAVICON_SIZE),
  });
  return `https://www.google.com/s2/favicons?${params}`;
}

/** @param {string} url */
function defaultTitle(url) {
  return new URL(url).hostname.replace(/^www\./, "");
}

function generateId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** @param {{ id: string, url: string, title: string }} tile */
function createTileElement(tile) {
  const node = tileTemplate.content.firstElementChild.cloneNode(true);
  const link = node.querySelector(".tile__link");
  const icon = node.querySelector(".tile__icon");
  const title = node.querySelector(".tile__title");
  const actions = node.querySelector(".tile__actions");
  const editButton = actions.querySelector('[data-action="edit"]');
  const removeButton = actions.querySelector('[data-action="remove"]');

  node.dataset.tileId = tile.id;
  link.href = tile.url;
  link.setAttribute("aria-label", tile.title);
  icon.src = faviconUrl(tile.url);
  title.textContent = tile.title;
  editButton.setAttribute("aria-label", `Edit ${tile.title}`);
  removeButton.setAttribute("aria-label", `Remove ${tile.title}`);

  actions.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    if (button.dataset.action === "edit") openDialog(tile);
    else if (button.dataset.action === "remove") await removeTile(tile.id);
  });

  return node;
}

/** @param {{ id: string, url: string, title: string }[]} tiles */
function renderTiles(tiles) {
  currentTiles = tiles;
  grid.replaceChildren();
  if (tiles.length === 0) {
    grid.append(emptyTemplate.content.cloneNode(true));
    return;
  }
  const fragment = document.createDocumentFragment();
  for (const tile of tiles) fragment.append(createTileElement(tile));
  grid.append(fragment);
}

/** @param {{ id: string, url: string, title: string } | null} [tile] */
function openDialog(tile = null) {
  editingTileId = tile?.id ?? null;
  form.reset();
  urlInput.setCustomValidity("");
  if (tile) {
    dialogTitle.textContent = "Edit tile";
    submitButton.textContent = "Save";
    urlInput.value = tile.url;
    titleInput.value = tile.title;
  } else {
    dialogTitle.textContent = "Add a tile";
    submitButton.textContent = "Add";
  }
  dialog.showModal();
  urlInput.focus();
  urlInput.select();
}

function closeDialog() {
  dialog.close();
  editingTileId = null;
}

addButton.addEventListener("click", () => openDialog());

cancelButton.addEventListener("click", () => closeDialog());

// Reset custom validity as the user types so the message clears on retry.
urlInput.addEventListener("input", () => urlInput.setCustomValidity(""));

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const url = normalizeUrl(urlInput.value);
  if (!url) {
    urlInput.setCustomValidity("Please enter a valid URL.");
    urlInput.reportValidity();
    return;
  }
  const title = titleInput.value.trim() || defaultTitle(url);
  if (editingTileId) {
    await updateTile(editingTileId, { url, title });
  } else {
    await addTile({ id: generateId(), url, title });
  }
  closeDialog();
});

enableDragAndDrop(grid, {
  getTiles: () => currentTiles,
  onReorder: (tiles) => saveTiles(tiles),
});

/** @param {string} size */
function applyTileSize(size) {
  const next = TILE_SIZES.includes(size) ? size : "medium";
  document.body.dataset.tileSize = next;
  for (const btn of sizeButtons) {
    btn.setAttribute("aria-pressed", String(btn.dataset.size === next));
  }
}

/** @param {string} theme */
function applyTheme(theme) {
  const next = THEMES.includes(theme) ? theme : "auto";
  document.documentElement.dataset.theme = next;
}

/** @param {string} url */
function applyBackground(url) {
  const valid = url ? normalizeUrl(url) : null;
  if (!valid) {
    document.body.style.removeProperty("--bg-image");
    return;
  }
  // Escape characters that would terminate the CSS url() string.
  const safe = valid.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  document.body.style.setProperty("--bg-image", `url("${safe}")`);
}

/** @param {import("./storage.js").Settings} settings */
function applySettings(settings) {
  currentSettings = settings;
  applyTileSize(settings.tileSize);
  applyTheme(settings.theme);
  applyBackground(settings.backgroundUrl);
}

/** @param {string} theme */
function selectThemeButton(theme) {
  draftTheme = THEMES.includes(theme) ? theme : "auto";
  for (const btn of themeButtons) {
    btn.setAttribute("aria-pressed", String(btn.dataset.theme === draftTheme));
  }
}

function openSettingsDialog() {
  if (!currentSettings) return;
  selectThemeButton(currentSettings.theme);
  bgInput.value = currentSettings.backgroundUrl;
  settingsDialog.showModal();
}

function closeSettingsDialog() {
  settingsDialog.close();
}

for (const btn of sizeButtons) {
  btn.addEventListener("click", () => {
    updateSettings({ tileSize: btn.dataset.size });
  });
}

for (const btn of themeButtons) {
  btn.addEventListener("click", () => selectThemeButton(btn.dataset.theme));
}

openSettingsButton.addEventListener("click", openSettingsDialog);
cancelSettingsButton.addEventListener("click", () => closeSettingsDialog());

settingsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await updateSettings({
    theme: draftTheme,
    backgroundUrl: bgInput.value.trim(),
  });
  closeSettingsDialog();
});

async function openImportDialog() {
  bookmarkList.replaceChildren();
  importDialog.showModal();
  const folders = await listFolders();
  const usable = folders.filter(({ urlCount }) => urlCount > 0);

  if (usable.length === 0) {
    const empty = document.createElement("p");
    empty.className = "bookmark-list__empty";
    empty.textContent = "No bookmarks found.";
    bookmarkList.append(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const { node, depth, urlCount } of usable) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "bookmark-folder";
    button.style.setProperty("--depth", String(depth));
    button.setAttribute("role", "listitem");

    const label = document.createElement("span");
    label.textContent = node.title || "Untitled folder";

    const count = document.createElement("span");
    count.className = "bookmark-folder__count";
    count.textContent = `${urlCount}`;

    button.append(label, count);
    button.addEventListener("click", () => importFromFolder(node.id));
    fragment.append(button);
  }
  bookmarkList.append(fragment);
}

function closeImportDialog() {
  importDialog.close();
}

/** @param {string} folderId */
async function importFromFolder(folderId) {
  const items = await readFolderUrls(folderId);
  if (items.length === 0) return;
  const newTiles = items.map(({ url, title }) => ({
    id: generateId(),
    url,
    title: title || defaultTitle(url),
  }));
  const existing = await getTiles();
  await saveTiles([...existing, ...newTiles]);
  closeImportDialog();
}

openImportButton.addEventListener("click", openImportDialog);
cancelImportButton.addEventListener("click", () => closeImportDialog());

// Re-render / re-apply when storage changes from any source (e.g. another tab).
onTilesChanged(renderTiles);
onSettingsChanged(applySettings);

(async () => {
  const [tiles, settings] = await Promise.all([getTiles(), getSettings()]);
  applySettings(settings);
  renderTiles(tiles);
})();
