// HTML5 drag-and-drop reordering for the tile grid.
//
// Listens at the grid level via event delegation; each tile element
// must expose its id through [data-tile-id] and be draggable.
//
// The module owns no state about the tile list itself — it asks the
// host for the current order and hands back the reordered list, so
// persistence and rendering stay in the host module.

/**
 * @param {HTMLElement} grid
 * @param {{
 *   getTiles: () => { id: string }[],
 *   onReorder: (tiles: { id: string }[]) => void,
 * }} options
 */
export function enableDragAndDrop(grid, { getTiles, onReorder }) {
  let draggedId = null;

  grid.addEventListener("dragstart", (event) => {
    const tile = event.target.closest(".tile");
    if (!tile) return;
    draggedId = tile.dataset.tileId;
    tile.classList.add("tile--dragging");
    event.dataTransfer.effectAllowed = "move";
    // Some browsers require any payload to be set for a drag to start.
    event.dataTransfer.setData("text/plain", draggedId);
  });

  grid.addEventListener("dragend", () => {
    grid
      .querySelector(".tile--dragging")
      ?.classList.remove("tile--dragging");
    clearIndicators();
    draggedId = null;
  });

  grid.addEventListener("dragover", (event) => {
    if (!draggedId) return;
    const target = event.target.closest(".tile");
    if (!target || target.dataset.tileId === draggedId) {
      clearIndicators();
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setIndicator(target, isPointerInLeftHalf(event, target));
  });

  grid.addEventListener("drop", (event) => {
    if (!draggedId) return;
    const target = event.target.closest(".tile");
    if (!target || target.dataset.tileId === draggedId) {
      clearIndicators();
      return;
    }
    event.preventDefault();
    const before = isPointerInLeftHalf(event, target);
    const targetId = target.dataset.tileId;
    clearIndicators();

    const reordered = reorder(getTiles(), draggedId, targetId, before);
    if (reordered) onReorder(reordered);
  });

  function clearIndicators() {
    const stale = grid.querySelectorAll(
      ".tile--drop-before, .tile--drop-after",
    );
    for (const el of stale) {
      el.classList.remove("tile--drop-before", "tile--drop-after");
    }
  }

  function setIndicator(target, before) {
    for (const el of grid.querySelectorAll(
      ".tile--drop-before, .tile--drop-after",
    )) {
      if (el !== target) {
        el.classList.remove("tile--drop-before", "tile--drop-after");
      }
    }
    target.classList.toggle("tile--drop-before", before);
    target.classList.toggle("tile--drop-after", !before);
  }
}

function isPointerInLeftHalf(event, target) {
  const rect = target.getBoundingClientRect();
  return event.clientX < rect.left + rect.width / 2;
}

function reorder(tiles, draggedId, targetId, before) {
  const fromIndex = tiles.findIndex((t) => t.id === draggedId);
  if (fromIndex === -1) return null;

  const next = tiles.slice();
  const [item] = next.splice(fromIndex, 1);
  let insertIndex = next.findIndex((t) => t.id === targetId);
  if (insertIndex === -1) return null;
  if (!before) insertIndex += 1;
  next.splice(insertIndex, 0, item);
  return next;
}
