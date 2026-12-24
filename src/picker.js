import { buildTree, getParentFolders } from "./document-tree.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const { SearchFilter } = foundry.applications.ux;

const MODULE_ID = "niks-picky-adventurer";
const TEMPLATES = `modules/${MODULE_ID}/templates`;

/** Tabs with more documents than this start with collapsed folders. */
const MAX_EXPANDED = 100;

/**
 * Asks the GM which documents of an adventure to import.
 */
export default class Picker extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {object} data
   * @param {Adventure} data.adventure
   * @param {Record<string, object[]>} data.toCreate
   * @param {Record<string, object[]>} data.toUpdate
   */
  constructor({ adventure, toCreate, toUpdate }) {
    super();
    this.#adventure = adventure;
    this.#documents = { create: toCreate, update: toUpdate };

    // Start with the adventure's own folders: the import can leave out the folders of the documents it contains
    const folders = [...(adventure._source.folders ?? []), ...(toCreate.Folder ?? []), ...(toUpdate.Folder ?? [])];
    this.#folders = new Map(folders.map((folder) => [folder._id, folder]));
    this.#newFolderIds = new Set((toCreate.Folder ?? []).map((folder) => folder._id));

    for (const [action, documents] of Object.entries(this.#documents)) {
      for (const [type, docs] of Object.entries(documents)) {
        for (const doc of docs) this.#data[action].set(`${type}.${doc._id}`, doc);
      }
    }
    this.tabGroups.action = this.#data.create.size ? "create" : "update";
  }

  static DEFAULT_OPTIONS = {
    classes: [MODULE_ID],
    tag: "form",
    window: {
      icon: "fa-solid fa-list-check",
      contentClasses: ["standard-form"],
      resizable: true,
    },
    position: {
      width: 560,
      height: 720,
    },
    form: {
      handler: this.#onSubmitForm,
      closeOnSubmit: true,
    },
    actions: {
      selectAll: this.#onSelectAll,
      selectNone: this.#onSelectNone,
      expandAll: this.#onExpandAll,
      collapseAll: this.#onCollapseAll,
    },
  };

  static PARTS = {
    tabs: { template: "templates/generic/tab-navigation.hbs" },
    tools: { template: `${TEMPLATES}/tools.hbs` },
    create: {
      template: `${TEMPLATES}/tree.hbs`,
      templates: [`${TEMPLATES}/tree-node.hbs`],
      scrollable: [""],
    },
    update: {
      template: `${TEMPLATES}/tree.hbs`,
      templates: [`${TEMPLATES}/tree-node.hbs`],
      scrollable: [""],
    },
    footer: { template: `${TEMPLATES}/footer.hbs` },
  };

  static TABS = {
    action: {
      tabs: [
        { id: "create", icon: "fa-solid fa-plus" },
        { id: "update", icon: "fa-solid fa-pen-to-square" },
      ],
      labelPrefix: "PICKER.TABS",
    },
  };

  #adventure;

  /** The import data by tab. */
  #documents;

  /** The same data by tab and `Type.id`. */
  #data = { create: new Map(), update: new Map() };

  /** All known folders by id. */
  #folders;

  /** Ids of the folders this import can create. */
  #newFolderIds;

  /** What the GM ticked, by tab, as `Type.id`. */
  #selected = { create: new Set(), update: new Set() };

  #query = "";

  /** Whether each folder was open before the search, which opens all folders with matches. */
  #openBeforeSearch = new Map();

  #resolve = () => {};

  get title() {
    return _loc("PICKER.title", { adventure: this.#adventure.name });
  }

  /**
   * Open the Picker and wait for the choice.
   * @param {object} data  See the constructor
   * @returns {Promise<{create: Set<string>, update: Set<string>}|null>}  The picked documents as `Type.id`, or null if
   *                                                                      the window was closed
   */
  static async pick(data) {
    const picker = new this(data);
    const { promise, resolve } = Promise.withResolvers();
    picker.#resolve = resolve;
    await picker.render({ force: true });
    return promise;
  }

  /* -------------------------------------------- */
  /*  Rendering                                   */
  /* -------------------------------------------- */

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    for (const [action, tab] of Object.entries(context.tabs)) {
      tab.label = `${_loc(tab.label)} (${this.#data[action].size})`;
    }
    return context;
  }

  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if (partId in this.#documents) {
      context.tab = context.tabs[partId];
      context.nodes = buildTree(this.#documents[partId], this.#folders);
      context.expanded = this.#data[partId].size <= MAX_EXPANDED;
      context.emptyLabel = `PICKER.TABS.${partId}Empty`;
    } else if (partId === "tools") context.query = this.#query;
    return context;
  }

  _attachPartListeners(partId, html, options) {
    super._attachPartListeners(partId, html, options);
    if (partId !== "tools") return;
    const search = html.querySelector("input[type=search]");
    const onSearch = foundry.utils.debounce(() => this.#search(search.value), 100);
    search.addEventListener("input", onSearch);
    search.addEventListener("keydown", (event) => {
      // Enter would submit the form, which starts the import
      if (event.key === "Enter") event.preventDefault();
    });
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    this.#openBeforeSearch.clear();
    if (this.#query) this.#search(this.#query, true);
    else this.#refresh();
  }

  _onClose(options) {
    super._onClose(options);
    this.#resolve(null); // Does nothing after a submit
  }

  /**
   * Show the selection in all checkboxes, folders and the footer.
   */
  #refresh() {
    const required = this.#getRequiredFolders();
    for (const action of Object.keys(this.#documents)) {
      const tab = this.#getTab(action);
      for (const box of tab.querySelectorAll("input[data-key]")) {
        const { key } = box.dataset;
        const isRequired = action === "create" && required.has(key);
        box.checked = isRequired || this.#selected[action].has(key);
        box.disabled = isRequired;
        const entry = box.closest(".entry");
        if (isRequired) entry.dataset.tooltip = _loc("PICKER.requiredFolder");
        else delete entry.dataset.tooltip;
      }
      for (const details of tab.querySelectorAll("details")) {
        const boxes = Picker.#getShownBoxes(details);
        const checked = boxes.filter((box) => box.checked).length;
        const folderBox = details.querySelector(":scope > summary input");
        folderBox.checked = checked > 0 && checked === boxes.length;
        folderBox.indeterminate = checked > 0 && checked < boxes.length;
        folderBox.disabled = boxes.length > 0 && boxes.every((box) => box.disabled);
      }
    }

    const { create, update } = this.#getSelection();
    this.element.querySelector(".picker-status").textContent = _loc("PICKER.status", {
      create: create.size,
      update: update.size,
    });
    this.element.querySelector("button[type=submit]").disabled = !create.size && !update.size;
  }

  /* -------------------------------------------- */
  /*  Selection                                   */
  /* -------------------------------------------- */

  /**
   * Folders that don't exist yet, but contain something the GM picked. Without them, it would end up at the top level
   * of the sidebar.
   * @returns {Set<string>}  As `Folder.id`
   */
  #getRequiredFolders() {
    const required = new Set();
    for (const [action, keys] of Object.entries(this.#selected)) {
      for (const key of keys) {
        for (const { _id } of getParentFolders(this.#data[action].get(key), this.#folders)) {
          if (this.#newFolderIds.has(_id)) required.add(`Folder.${_id}`);
        }
      }
    }
    return required;
  }

  #getSelection() {
    return {
      create: this.#selected.create.union(this.#getRequiredFolders()),
      update: new Set(this.#selected.update),
    };
  }

  #getTab(action) {
    return this.element.querySelector(`.tab[data-tab="${action}"]`);
  }

  /** The checkboxes of all documents in an element that the search doesn't hide. */
  static #getShownBoxes(element) {
    return Array.from(element.querySelectorAll(".entry:not([hidden]) input"));
  }

  /**
   * Select or unselect documents of a tab.
   * @param {HTMLElement} element  A document's row, or an element with all documents to change. Those hidden by the
   *                               search stay as they are.
   * @param {boolean} checked
   */
  #select(element, checked) {
    const selected = this.#selected[element.closest(".tab").dataset.tab];
    const boxes = element.matches(".entry") ? [element.querySelector("input")] : Picker.#getShownBoxes(element);
    for (const box of boxes) {
      if (box.disabled) continue;
      if (checked) selected.add(box.dataset.key);
      else selected.delete(box.dataset.key);
    }
    this.#refresh();
  }

  _onChangeForm(formConfig, event) {
    super._onChangeForm(formConfig, event);
    const box = event.target;
    if (box.matches(".entry input")) this.#select(box.closest(".entry"), box.checked);
    else if (box.matches("summary input")) this.#select(box.closest("details"), box.checked);
  }

  /* -------------------------------------------- */
  /*  Search                                      */
  /* -------------------------------------------- */

  /**
   * Show only documents whose name, or the name of a folder they are in, contains the query.
   */
  #search(value, force = false) {
    const query = SearchFilter.cleanQuery(value).toLowerCase();
    if (query === this.#query && !force) return;
    const allDetails = Array.from(this.element.querySelectorAll(".tab details"));
    if (query && !this.#openBeforeSearch.size) {
      for (const details of allDetails) this.#openBeforeSearch.set(details, details.open);
    }
    this.#query = query;

    const matches = (element) => {
      return SearchFilter.cleanQuery(element.querySelector(".name").textContent).toLowerCase().includes(query);
    };
    const filter = (details, parentMatches) => {
      const showAll = parentMatches || matches(details.querySelector(":scope > summary"));
      let shown = false;
      for (const child of details.querySelector(":scope > .contents").children) {
        if (child.matches("details")) shown = filter(child, showAll) || shown;
        else {
          child.hidden = !showAll && !matches(child);
          shown ||= !child.hidden;
        }
      }
      details.hidden = !shown;
      if (query) details.open = shown;
      return shown;
    };

    for (const action of Object.keys(this.#documents)) {
      const tab = this.#getTab(action);
      const shown = Array.from(tab.querySelectorAll(":scope > details"), (details) => filter(details, !query));
      const noMatches = tab.querySelector(".no-matches");
      if (noMatches) noMatches.hidden = shown.includes(true);
    }
    if (!query) {
      for (const [details, open] of this.#openBeforeSearch) details.open = open;
      this.#openBeforeSearch.clear();
    }
    this.#refresh();
  }

  /* -------------------------------------------- */
  /*  Actions and submission                      */
  /* -------------------------------------------- */

  static #onSelectAll() {
    this.#select(this.#getTab(this.tabGroups.action), true);
  }

  static #onSelectNone() {
    this.#select(this.#getTab(this.tabGroups.action), false);
  }

  static #onExpandAll() {
    for (const details of this.#getTab(this.tabGroups.action).querySelectorAll("details")) details.open = true;
  }

  static #onCollapseAll() {
    for (const details of this.#getTab(this.tabGroups.action).querySelectorAll("details")) details.open = false;
  }

  static #onSubmitForm() {
    this.#resolve(this.#getSelection());
  }
}
