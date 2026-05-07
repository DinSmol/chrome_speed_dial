import {
  getPages,
  onPagesChanged,
  addPage,
  removePage,
  renamePage,
  addTile,
  removeTile,
  updateTile,
  setPageTiles,
  getSettings,
  updateSettings,
  onSettingsChanged,
} from "./storage.js";
import { enableDragAndDrop } from "./dnd.js";
import { listFolders, readFolderUrls } from "./bookmarks.js";

const FAVICON_SIZE = 64;
const TILE_SIZES = ["small", "medium", "large"];
const THEMES = ["auto", "light", "dark"];
// Active page is intentionally per-browser, not synced — each device may
// prefer to land on a different page when opening a new tab.
const ACTIVE_PAGE_STORAGE_KEY = "speedDial.activePageId";

/** @type {import("./storage.js").Page[]} */
let currentPages = [];
let activePageId = "";
/** @type {import("./storage.js").Settings | null} */
let currentSettings = null;
/** @type {string | null} — id of the tile currently being edited, or null when adding. */
let editingTileId = null;
/** @type {string} — theme staged in the open settings dialog. */
let draftTheme = "auto";
/** @type {"add" | "rename"} */
let pageDialogMode = "add";
let renamingPageId = "";

const grid = document.getElementById("tile-grid");
const tileTemplate = document.getElementById("tile-template");
const emptyTemplate = document.getElementById("empty-template");

const tabBar = document.getElementById("tab-bar");
const tabTemplate = document.getElementById("tab-template");
const addPageButton = document.getElementById("add-page");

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

const pageDialog = document.getElementById("page-dialog");
const pageForm = document.getElementById("page-form");
const pageDialogTitle = document.getElementById("page-dialog-title");
const submitPageButton = document.getElementById("submit-page");
const cancelPageButton = document.getElementById("cancel-page");
const pageNameInput = document.getElementById("page-name-input");

/* ------------------------- Helpers ------------------------- */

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

/**
 * Resolve a favicon via Chrome's own cache (the same cache the bookmark
 * bar uses), exposed by the "favicon" manifest permission. For sites the
 * user has visited this returns the real icon; for unvisited sites Chrome
 * returns its default globe.
 * @param {string} pageUrl
 */
function faviconUrl(pageUrl) {
  const url = new URL(chrome.runtime.getURL("/_favicon/"));
  url.searchParams.set("pageUrl", pageUrl);
  url.searchParams.set("size", String(FAVICON_SIZE));
  return url.toString();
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

function getActivePage() {
  return (
    currentPages.find((page) => page.id === activePageId) ?? currentPages[0]
  );
}

/** @param {string} id */
function persistActivePageId(id) {
  try {
    localStorage.setItem(ACTIVE_PAGE_STORAGE_KEY, id);
  } catch {
    // localStorage can be unavailable in some contexts; in-memory is fine.
  }
}

function readPersistedActivePageId() {
  try {
    return localStorage.getItem(ACTIVE_PAGE_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

/* ------------------------- Tab rendering ------------------------- */

/** @param {import("./storage.js").Page[]} pages */
function renderTabs(pages) {
  // Strip every tab; the persistent + button is kept and re-attached.
  for (const child of [...tabBar.children]) {
    if (child !== addPageButton) child.remove();
  }
  const fragment = document.createDocumentFragment();
  for (const page of pages) {
    const node = tabTemplate.content.firstElementChild.cloneNode(true);
    const nameButton = node.querySelector(".tab__name");
    const removeTabButton = node.querySelector(".tab__remove");

    const isActive = page.id === activePageId;
    node.classList.toggle("tab--active", isActive);
    node.setAttribute("aria-selected", String(isActive));
    nameButton.textContent = page.name;
    removeTabButton.disabled = pages.length <= 1;
    removeTabButton.setAttribute("aria-label", `Remove ${page.name}`);

    nameButton.addEventListener("click", () => switchPage(page.id));
    nameButton.addEventListener("dblclick", () => openPageDialog(page));
    removeTabButton.addEventListener("click", (event) => {
      event.stopPropagation();
      handleRemovePage(page.id);
    });

    fragment.append(node);
  }
  tabBar.insertBefore(fragment, addPageButton);
}

/* ------------------------- Page CRUD ------------------------- */

/** @param {string} pageId */
function switchPage(pageId) {
  if (pageId === activePageId) return;
  if (!currentPages.find((page) => page.id === pageId)) return;
  activePageId = pageId;
  persistActivePageId(pageId);
  renderAll();
}

/** @param {{ id: string, name: string } | null} [page] */
function openPageDialog(page = null) {
  pageDialogMode = page ? "rename" : "add";
  renamingPageId = page?.id ?? "";
  pageNameInput.setCustomValidity("");
  pageNameInput.value = page?.name ?? "";
  pageDialogTitle.textContent = page ? "Rename page" : "New page";
  submitPageButton.textContent = page ? "Save" : "Add";
  pageDialog.showModal();
  pageNameInput.focus();
  pageNameInput.select();
}

function closePageDialog() {
  pageDialog.close();
}

/** @param {string} pageId */
async function handleRemovePage(pageId) {
  const page = currentPages.find((p) => p.id === pageId);
  if (!page || currentPages.length <= 1) return;
  const tileCount = page.tiles.length;
  const confirmation =
    tileCount > 0
      ? `Remove "${page.name}" and its ${tileCount} tile${
          tileCount === 1 ? "" : "s"
        }?`
      : `Remove "${page.name}"?`;
  if (!confirm(confirmation)) return;
  if (activePageId === pageId) {
    const fallback = currentPages.find((p) => p.id !== pageId);
    if (fallback) {
      activePageId = fallback.id;
      persistActivePageId(fallback.id);
    }
  }
  await removePage(pageId);
}

/* ------------------------- Tile rendering ------------------------- */

/** @param {import("./storage.js").Tile} tile */
function createTileElement(tile) {
  const node = tileTemplate.content.firstElementChild.cloneNode(true);
  const link = node.querySelector(".tile__link");
  const icon = node.querySelector(".tile__icon");
  const title = node.querySelector(".tile__title");
  const actions = node.querySelector(".tile__actions");
  const editButton = actions.querySelector('[data-action="edit"]');
  const removeTileButton = actions.querySelector('[data-action="remove"]');

  node.dataset.tileId = tile.id;
  link.href = tile.url;
  link.setAttribute("aria-label", tile.title);
  icon.src = faviconUrl(tile.url);
  title.textContent = tile.title;
  editButton.setAttribute("aria-label", `Edit ${tile.title}`);
  removeTileButton.setAttribute("aria-label", `Remove ${tile.title}`);

  actions.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    if (button.dataset.action === "edit") openDialog(tile);
    else if (button.dataset.action === "remove")
      await removeTile(activePageId, tile.id);
  });

  return node;
}

/** @param {import("./storage.js").Tile[]} tiles */
function renderTiles(tiles) {
  grid.replaceChildren();
  if (tiles.length === 0) {
    grid.append(emptyTemplate.content.cloneNode(true));
    return;
  }
  const fragment = document.createDocumentFragment();
  for (const tile of tiles) fragment.append(createTileElement(tile));
  grid.append(fragment);
}

function renderAll() {
  renderTabs(currentPages);
  const active = getActivePage();
  renderTiles(active ? active.tiles : []);
}

/* ------------------------- Tile dialog (add / edit) ------------------------- */

/** @param {import("./storage.js").Tile | null} [tile] */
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
    await updateTile(activePageId, editingTileId, { url, title });
  } else {
    await addTile(activePageId, { id: generateId(), url, title });
  }
  closeDialog();
});

/* ------------------------- Page dialog wiring ------------------------- */

addPageButton.addEventListener("click", () => openPageDialog());
cancelPageButton.addEventListener("click", () => closePageDialog());

pageNameInput.addEventListener("input", () =>
  pageNameInput.setCustomValidity(""),
);

pageForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = pageNameInput.value.trim();
  if (!name) {
    pageNameInput.setCustomValidity("Please enter a name.");
    pageNameInput.reportValidity();
    return;
  }
  if (pageDialogMode === "rename") {
    if (renamingPageId) await renamePage(renamingPageId, name);
  } else {
    const created = await addPage(name);
    activePageId = created.id;
    persistActivePageId(created.id);
    // onPagesChanged may have fired before we updated activePageId above,
    // in which case it rendered with a stale active id — re-render now.
    renderAll();
  }
  closePageDialog();
});

/* ------------------------- Drag and drop ------------------------- */

enableDragAndDrop(grid, {
  getTiles: () => getActivePage()?.tiles ?? [],
  onReorder: (tiles) => setPageTiles(activePageId, tiles),
});

/* ------------------------- Settings ------------------------- */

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

/* ------------------------- Bookmark import ------------------------- */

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
  const active = getActivePage();
  if (!active) return;
  await setPageTiles(active.id, [...active.tiles, ...newTiles]);
  closeImportDialog();
}

openImportButton.addEventListener("click", openImportDialog);
cancelImportButton.addEventListener("click", () => closeImportDialog());

/* ------------------------- Storage subscriptions ------------------------- */

onPagesChanged((pages) => {
  currentPages = pages;
  if (pages.length === 0) {
    activePageId = "";
  } else if (!pages.find((p) => p.id === activePageId)) {
    activePageId = pages[0].id;
    persistActivePageId(activePageId);
  }
  renderAll();
});

onSettingsChanged(applySettings);

/* ------------------------- Init ------------------------- */

(async () => {
  const [pages, settings] = await Promise.all([getPages(), getSettings()]);
  currentPages = pages;
  const persisted = readPersistedActivePageId();
  activePageId = pages.find((p) => p.id === persisted)?.id ?? pages[0].id;
  applySettings(settings);
  renderAll();
})();
