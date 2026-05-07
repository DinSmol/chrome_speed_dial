import {
  getTiles,
  addTile,
  removeTile,
  saveTiles,
  onTilesChanged,
  getSettings,
  updateSettings,
  onSettingsChanged,
} from "./storage.js";
import { enableDragAndDrop } from "./dnd.js";

const FAVICON_SIZE = 64;
const TILE_SIZES = ["small", "medium", "large"];

let currentTiles = [];

const grid = document.getElementById("tile-grid");
const tileTemplate = document.getElementById("tile-template");
const emptyTemplate = document.getElementById("empty-template");
const addButton = document.getElementById("add-tile");
const dialog = document.getElementById("add-dialog");
const form = document.getElementById("add-form");
const urlInput = document.getElementById("url-input");
const titleInput = document.getElementById("title-input");
const cancelButton = document.getElementById("cancel-add");
const sizeControl = document.getElementById("size-control");
const sizeButtons = sizeControl.querySelectorAll(".segmented__button");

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
  const remove = node.querySelector(".tile__remove");

  node.dataset.tileId = tile.id;
  link.href = tile.url;
  link.setAttribute("aria-label", tile.title);
  icon.src = faviconUrl(tile.url);
  title.textContent = tile.title;
  remove.setAttribute("aria-label", `Remove ${tile.title}`);

  remove.addEventListener("click", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    await removeTile(tile.id);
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

function openDialog() {
  form.reset();
  urlInput.setCustomValidity("");
  dialog.showModal();
  urlInput.focus();
}

function closeDialog() {
  dialog.close();
}

addButton.addEventListener("click", openDialog);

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
  await addTile({ id: generateId(), url, title });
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

for (const btn of sizeButtons) {
  btn.addEventListener("click", () => {
    updateSettings({ tileSize: btn.dataset.size });
  });
}

// Re-render / re-apply when storage changes from any source (e.g. another tab).
onTilesChanged(renderTiles);
onSettingsChanged((settings) => applyTileSize(settings.tileSize));

(async () => {
  const [tiles, settings] = await Promise.all([getTiles(), getSettings()]);
  applyTileSize(settings.tileSize);
  renderTiles(tiles);
})();
