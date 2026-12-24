# Changelog

All notable changes to **Nik's Picky Adventurer (`niks-picky-adventurer`)** are documented in this file.

## [14.1.0] - 2026-12-24
### Added
- **New window**: Pick documents in a checkbox tree that shows the adventure's folders. Tick single documents, whole folders or a whole document type.
- **Search**: Find documents by their name or the name of their folder.
- **Select everything**: One click selects everything in a tab, so importing a whole adventure is quick.
- **Folders come along**: Missing folders of the documents you pick are created too, so the documents no longer end up at the top level of the sidebar.

### Changed
- **Foundry 14.371**: This is now the minimum version. Foundry V13 is no longer supported.
- **Imports by other modules**: Imports that modules or macros start without a dialog are no longer interrupted.
- **Original module**: kaelad's Picky Adventurer is now marked as a conflict, because both together open two windows.

### Fixed
- **Missing documents**: When an adventure was imported again without its folders, documents in folders weren't listed.
- **D&D 5e import options**: Options you unticked in the import window were ticked again the next time.
- **Nothing selected**: You can no longer start an import without picking anything. It counted as an import and could switch the active scene.
- **Order**: Folders and documents at the top level now follow the adventure's order.
- **Unnamed combat encounters**: They no longer show up as blank entries.
- **Large adventures**: Selecting all documents is now instant.
- **Progress bar**: It now shows the real progress of the documents you picked.

## [14.0.1] - 2026-11-30
### Changed
- **Foundry 14.371**: Verified with Foundry 14.371. Nothing else changes.

## [14.0.0] - 2026-11-13
### Changed
- **New name**: The module is now **Nik's Picky Adventurer**, based on kaelad's Picky Adventurer. It installs as a new module, so disable the old Picky Adventurer before enabling this one.
- **Foundry V14**: Verified for Foundry V14. Foundry V13 keeps working.

### Added
- **German translation**.

### Fixed
- **D&D 5e import options**: Extra import steps you ticked in a D&D 5e adventure's import window were skipped once you picked your documents. They run again now.
