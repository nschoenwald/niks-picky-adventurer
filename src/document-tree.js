/**
 * @typedef TreeNode
 * @property {string} name
 * @property {string} [icon]
 * @property {TreeNode[]} children                 Subfolders, without empty ones
 * @property {{key: string, name: string}[]} entries  Documents, with the key `Type.id`
 * @property {number} count                        Number of documents in this node and all its subfolders
 */

/**
 * Arrange import data like the sidebar: one node per document type, with the adventure's folders below it.
 * @param {Record<string, object[]>} documents  Document data by document type
 * @param {Map<string, object>} folders         Data of all known folders by id. Documents in unknown folders are
 *                                              listed at the top level of their type.
 * @returns {TreeNode[]}
 */
export function buildTree(documents, folders) {
  return Object.entries(documents).map(([type, docs]) => {
    const root = type === "Folder" ? buildFolderList(docs, folders) : buildTypeTree(type, docs, folders);
    root.name = typeLabel(type);
    root.icon = CONFIG[type]?.sidebarIcon;
    return root;
  });
}

/**
 * The folders that contain a document or folder, from the inside out.
 * @param {object} data                  Document or folder data
 * @param {Map<string, object>} folders
 * @returns {object[]}
 */
export function getParentFolders(data, folders) {
  const parents = new Set();
  let folder = folders.get(data.folder);
  while (folder && !parents.has(folder)) {
    parents.add(folder);
    folder = folders.get(folder.folder);
  }
  return [...parents];
}

function buildTypeTree(type, docs, folders) {
  const root = { children: [], entries: [] };
  const nodes = new Map();

  // Only folders with documents in them get a node
  const getNode = (folder) => {
    if (!folder) return root;
    let node = nodes.get(folder._id);
    if (!node) {
      node = { name: folder.name, folder, children: [], entries: [] };
      nodes.set(folder._id, node);
    }
    return node;
  };

  for (const doc of docs) {
    const parents = getParentFolders(doc, folders);
    getNode(parents[0]).entries.push(doc);
    for (const [i, folder] of parents.entries()) {
      const node = getNode(folder);
      if (node.placed) continue; // Also keeps folders that contain each other from nesting endlessly
      node.placed = true;
      getNode(parents[i + 1]).children.push(node);
    }
  }

  const finish = (node) => {
    const compare = node.folder?.sorting === "a" ? compareNames : compareSort;
    node.children.sort((a, b) => compare(a.folder, b.folder));
    node.children.forEach(finish);
    node.entries = node.entries.sort(compare).map((doc) => createEntry(type, doc));
    node.count = node.children.reduce((count, child) => count + child.count, node.entries.length);
  };
  finish(root);
  return root;
}

/**
 * Folders are grouped by the document type they are for, and named with their full path.
 */
function buildFolderList(docs, folders) {
  const byType = Map.groupBy(docs, (folder) => folder.type);
  const children = Array.from(byType, ([type, typeFolders]) => {
    const entries = typeFolders.map((folder) => {
      const path = [folder, ...getParentFolders(folder, folders)].map((f) => f.name).reverse();
      return createEntry("Folder", { _id: folder._id, name: path.join(" / ") });
    });
    entries.sort(compareNames);
    return { name: typeLabel(type), icon: CONFIG[type]?.sidebarIcon, children: [], entries, count: entries.length };
  });
  return { children, entries: [], count: docs.length };
}

function createEntry(type, { _id, name }) {
  return { key: `${type}.${_id}`, name: name || _loc("PICKER.unnamed") };
}

function typeLabel(type) {
  return _loc(getDocumentClass(type)?.metadata.labelPlural ?? type);
}

function compareNames(a, b) {
  return a.name.localeCompare(b.name, game.i18n.lang);
}

function compareSort(a, b) {
  return (a.sort ?? 0) - (b.sort ?? 0);
}
