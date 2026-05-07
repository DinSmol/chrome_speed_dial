// Helpers for reading the user's Chrome bookmarks tree and turning a
// chosen folder's direct URL children into tile records.

/** @typedef {chrome.bookmarks.BookmarkTreeNode} BookmarkNode */

/**
 * @typedef {{ node: BookmarkNode, depth: number, urlCount: number }}
 *   FolderEntry
 */

/**
 * Flatten the bookmark tree into a depth-first list of folder entries.
 * The unnamed root node and any empty top-level folders are skipped so
 * the picker only shows things the user can act on.
 *
 * @param {BookmarkNode[]} nodes
 * @param {number} [depth]
 * @returns {FolderEntry[]}
 */
export function flattenFolders(nodes, depth = 0) {
  const out = [];
  for (const node of nodes ?? []) {
    if (!node.children) continue;
    const urlCount = node.children.filter((child) => child.url).length;
    out.push({ node, depth, urlCount });
    out.push(...flattenFolders(node.children, depth + 1));
  }
  return out;
}

/**
 * Read the entire bookmarks tree, skipping the synthetic root.
 * @returns {Promise<FolderEntry[]>}
 */
export async function listFolders() {
  const tree = await chrome.bookmarks.getTree();
  const top = tree[0]?.children ?? [];
  return flattenFolders(top, 0);
}

/**
 * @param {string} folderId
 * @returns {Promise<{ url: string, title: string }[]>}
 *   Direct URL children of the folder, in the order the browser returns them.
 */
export async function readFolderUrls(folderId) {
  const children = await chrome.bookmarks.getChildren(folderId);
  return children
    .filter((child) => typeof child.url === "string" && child.url.length > 0)
    .map((child) => ({ url: child.url, title: child.title ?? "" }));
}
