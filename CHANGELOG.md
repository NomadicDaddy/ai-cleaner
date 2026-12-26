# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.3.0] - 2026-12-26

### Added

- `--agent <name>` cleans only the named preset, and can be repeated. It works together with
  `usePresets` in the configuration: a preset runs only when both allow it. The configuration's own
  `targets` and `targetPaths` are skipped for that run.
- `--older-than <age>`, for example `--older-than 30d`, spares everything younger than that age. It
  can only make a cleanup smaller: what the retention rule keeps stays in any case.
- LM Studio preset: server logs, application logs, crash reports and shell caches, all aggressive.
- Buzz preset, for Buzz Desktop 0.5 on Windows: agent logs and crash reports older than 14 days, the
  managed npm cache and the WebView caches, all aggressive. It cleans only while Buzz and its agents
  are closed. The paths and program names come from the source of Buzz Desktop 0.5.30, not from an
  installed copy. Buzz 1.0 uses other folders and isn't covered.
- A target can name programs in `closedProcesses`. While one of them runs, or when the running
  programs can't be listed, `--apply` refuses the target and deletes nothing from it.
- Agent Browser is listed as checked, with nothing to clean: no folder in it proved disposable.

### Changed

- ai-cleaner needs Bun 1.4.5 or later. Version 1.2.0 ran on Bun 1.3.14.
- `keepDays: 0` needs `allowEmpty: true`, like `keepCount: 0`, because both delete everything. A
  configuration without it stops with an error before anything is processed.
- For contributors: `build` also checks the packed package, `smoke:qc:fast` runs all checks except
  the build, and the Git hooks look for credentials and private files before each commit. The
  development tools are up to date.

### Fixed

- A target that is disabled, or aggressive in a normal run, no longer stops the whole run when its
  path has a problem, such as a missing environment variable.

### Security

- The folder of a target that is disabled, or aggressive in a normal run, is no longer cleaned
  through another entry. The code on GitHub until now, also named 1.2.0, deleted from it with
  `--apply` when another target or `targetPaths` covered it.
- The bundled configuration no longer has a target left over from development,
  `./test-harness/logs`. With `--apply --aggressive --confirm-aggressive`, it deleted all but the
  newest two entries in a folder of that name under the current directory. The configuration for
  trying the tool by hand is now `test/harness-config.json`, which isn't in the package.
- A `.env` file in the current directory can no longer change which folders are cleaned. Paths with
  `$VAR` or `%VAR%` use only the variables of the system.
- Folders inside protected system directories are refused, not only those directories themselves,
  and so is a cleanup path that points to a file.
- A folder under `targetPaths` named like a built-in JavaScript property, for example `constructor`,
  now follows the default retention rule. In a configuration with `overrides`, `--apply` deleted
  everything the cleanup found for such a folder. `usePresets` no longer accepts such a name unless a
  preset has it.
- Error messages from the file system are escaped before they are printed, so a file name can't
  forge or change lines in the output.

### Known issues

- The project's own code audits last ran on 2026-08-05 and weren't repeated for this release. The
  changes to the program's code since 1.2.0 were reviewed by hand.

## [1.2.0] - 2026-07-27, released untagged

### Added

- The bundled configuration now covers Devin (editor and CLI logs, crash reports, superseded build caches, and editor shell caches for both channels) and T3 Code (rotated server and desktop logs, provider capability caches, desktop shell caches, and stale pending updates). Both tools store disposable data beside irreplaceable state, so their targets are deliberately narrow.
- A tracked MIT `LICENSE` file is now included in the published package, matching the terms the manifest and README already declared.
- An ESLint toolchain was added to the project, exposed through a `lint` script and folded into `smoke:qc`.
- A pre-push git hook (`aidd-history-guard`) lets repositories without a push remote keep local `.aidd` blueprints tracked, but blocks repositories with a push remote from publishing tracked or historical `.aidd` content.
- `scripts/verify-build.ts` proves the built command runs its help and default dry-run paths from a working directory outside the repository.
- A custom `scripts/require-bun.ts` preinstall guard replaces the third-party `only-allow bun` dependency.

### Changed

- The single 845-line `index.ts` entry point was split into seven private internal modules under `src/` (configuration, CLI parsing, filesystem safety, cleanup, targets, reporting, and orchestration) while preserving the safety pipeline and executable contract. The published package now includes `src/`.
- `smoke:qc` now runs `lint` and verifies the built bundle from an external working directory.
- The bundled agent-home list was tightened: the duplicate `codeium-windsurf` preset was collapsed into a single `windsurf` id, and private tooling references were removed from the docs, tests, and configuration so the public repository is self-contained.
- Development dependency versions were advanced (`@types/node` to 26, plus prettier, eslint, typescript-eslint, and related plugins) to match the workspace TypeScript toolchain standard.

### Fixed

- The `brace-expansion` transitive dependency (pulled through `minimatch` by the ESLint toolchain) was updated to resolve advisory GHSA-mh99-v99m-4gvg. `bun audit` now reports zero vulnerabilities.

### Security

- All untrusted values printed to the console (target names, tool names, configured paths, resolved roots, artifact paths) are now escaped through a single formatter before output, preventing control characters in agent names from forging or altering terminal and captured-log text.

## [1.1.0] - 2026-07-16, released untagged

### Added

- The package now installs an `ai-cleaner` command and includes its default configuration when packed.
- Presets now cover every canonical agent home, including new cleanup targets for Grok and Zcode and corrected runtime paths for Kilo and OpenCode.
- Presets can be defined and selected entirely in `config.json`; empty presets record agent homes that have no proven disposable files.

### Changed

- The project and package were renamed from `aicleaner` to `ai-cleaner`.
- Cleanup now previews by default. Deletion requires `--apply`, and aggressive deletion also requires `--aggressive --confirm-aggressive`.
- The bundled preset list now targets only immediate log, cache, session, and archived-crash entries that can be retained independently. Skill links, agent definitions, databases, authentication data, and persistent configuration are excluded.
- `config.json` is now the single default and example configuration. The duplicate `config.example.json` file was removed.
- Dependency versions are locked with Bun's text lockfile, and Node type definitions now match the declared Node 24 runtime.

### Fixed

- Configuration is validated as untrusted input before filesystem access. Invalid enums, booleans, paths, retention rules, preset references, and unknown fields now stop the run.
- Duplicate and ancestor/descendant cleanup targets are rejected instead of being processed under conflicting retention policies.
- Filesystem scan and deletion failures now produce a nonzero exit code, while successful no-op runs still exit normally.
- `--config` now reports a missing value when followed by another option.
- Production installs no longer depend on a development-only `preinstall` executable.
- Count-based retention sorts only when ordering is required; day-based retention filters entries directly.

### Security

- Filesystem, drive, and share roots are rejected dynamically, and configured paths cannot traverse symbolic links, junctions, or reparse points.
- Cleanup plans record canonical roots, reject overlapping targets, and revalidate root identity and artifact containment immediately before deletion.
- Recursive deletion is refused when a selected subtree contains sensitive files or linked content.
- `keepCount: 0` requires `allowEmpty: true`, and destructive modes require explicit command-line confirmation.

## [1.0.0] - date unrecorded, released untagged

- Initial release.
