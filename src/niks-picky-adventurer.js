import Picker from "./picker.js";

/** Thrown to stop an import after the GM closed the Picker. Never leaves `Adventure#import`. */
class ImportCancelled extends Error {}

Hooks.once("setup", wrapImport);
Hooks.on("preImportAdventure", onPreImportAdventure);

/**
 * Have `Adventure#import` wait for the Picker before it imports anything. It awaits the functions in
 * `options.preImport` after this hook and passes them the import data, which they may change.
 */
function onPreImportAdventure(adventure, options) {
  // Imports started by code that doesn't want to ask the user anything
  if (options.dialog === false) return;

  // Deprecated V1 importers with their own import workflow don't support preImport functions: use the normal workflow
  if (!Array.isArray(options.preImport)) {
    adventure.import(options);
    return false;
  }

  // A new array, because the current one can belong to the caller
  options.preImport = [pickDocuments, ...options.preImport];
}

/**
 * A preImport function: ask which documents to import and remove all others from the import data.
 * @this {Adventure}
 * @param {AdventureImportData} importData
 */
async function pickDocuments(importData) {
  const { toCreate, toUpdate } = importData;
  if (!countDocuments(toCreate) && !countDocuments(toUpdate)) return;

  const picked = await Picker.pick({ adventure: this, toCreate, toUpdate });
  if (!picked) throw new ImportCancelled();
  keepDocuments(toCreate, picked.create);
  keepDocuments(toUpdate, picked.update);

  // The world can change while the Picker is open, and creating an existing document or updating a missing one fails
  const pickedCount = countDocuments(toCreate) + countDocuments(toUpdate);
  keepDocuments(toCreate, null, (type, id) => !game.collections.get(type).has(id));
  keepDocuments(toUpdate, null, (type, id) => game.collections.get(type).has(id));
  importData.documentCount = countDocuments(toCreate) + countDocuments(toUpdate);

  const skipped = pickedCount - importData.documentCount;
  if (skipped) ui.notifications.warn("PICKER.skipped", { format: { count: skipped } });
  if (!importData.documentCount) throw new ImportCancelled();
}

/**
 * Remove documents from import data, in place.
 * @param {Record<string, object[]>} documents            Document data by document type
 * @param {Set<string>|null} keys                         The documents to keep, as `Type.id`, or null for all
 * @param {(type: string, id: string) => boolean} [test]  An additional condition for documents to keep
 */
function keepDocuments(documents, keys, test = () => true) {
  for (const [type, docs] of Object.entries(documents)) {
    const kept = docs.filter((doc) => (!keys || keys.has(`${type}.${doc._id}`)) && test(type, doc._id));
    if (kept.length) documents[type] = kept;
    else delete documents[type];
  }
}

function countDocuments(documents) {
  return Object.values(documents).reduce((count, docs) => count + docs.length, 0);
}

/**
 * Make a cancelled Picker end the import the way Foundry ends it when the overwrite warning is declined.
 */
function wrapImport() {
  const { prototype } = CONFIG.Adventure.documentClass;
  const original = prototype.import;
  prototype.import = async function (...args) {
    try {
      return await original.apply(this, args);
    } catch (err) {
      if (err instanceof ImportCancelled) return { created: [], updated: [] };
      throw err;
    }
  };
}
