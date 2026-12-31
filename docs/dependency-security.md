# Dependency security overrides

The `overrides` in `pnpm-workspace.yaml` move transitive packages to patched releases
when the package that depends on them has not published a fix. Each one is scoped as
narrowly as the advisory allows. Remove an override once the lockfile resolves a patched
version without it.

| Override | Advisory | Why it is needed | Remove when |
| --- | --- | --- | --- |
| `glob@>=9.0.0 <15.0.14` -> `^15.0.14` | GHSA-3g3m-2fjr-6pw4; GHSA-qxr8-q827-836c; GHSA-c6wh-w8c3-cv3g; GHSA-ph72-6qx5-m2gq; GHSA-c2rc-mfgr-7g6v; GHSA-hp5p-9wvv-f553 | The newer advisories require glob 15.0.14. Storybook's docgen plugin and the root `rimraf` 6 declare glob 13, and `@electron/asar` 4 (through `@electron/packager` and `@electron/universal`) declares an older major. | All three parents declare glob 15. |
| `electron-installer-common@0.10.4>glob` and `rimraf@2.6.3>glob` -> `^15.0.14` | GHSA-c6wh-w8c3-cv3g and later glob advisories | These advisories also affect glob 7. The Debian maker's `electron-installer-common` 0.10.4 (latest) declares glob 7, and `temp` 0.9.4 (latest, used by `electron-winstaller`) pins `rimraf ~2.6.2`, which declares glob 7. Both callers are patched for glob 14/15's API (see below), so the overrides are scoped to exactly these versions. Any other glob 7 or 8 caller keeps its own version and gets its own alert, rather than silently receiving an API it cannot call. | Each parent declares glob 15.0.14 or later. |
| `@electron/asar@<4.0.0` -> `^4.3.1` | Removes the last glob 7 parent | `@electron/asar` 3 declares glob 7 and calls `promisify(glob)`, so with glob 14+ its `createPackage` would never finish. `electron-installer-common` and `electron-winstaller` use it only for `extractFile`, which asar 4 keeps with the same signature. Asar 4 is an ES module and needs Node 22.12 or later for `require()`; the packaging jobs use Node 24, and `@electron/packager` already loads asar 4 the same way. | Both parents declare `@electron/asar` 4. |
| `minimatch@>=7.0.0 <11.0.25` -> `^11.0.25` | GHSA-g3hv-75wg-m249; GHSA-cf2h-pxjq-68xw; GHSA-p9q2-3w37-w9wr and subsequent fixes | Keep the current security floor at minimatch 11.0.25. ESLint, `@eslint/config-array`, `typescript-eslint`, and `@electron/asar` declare minimatch 10. | Its parents declare minimatch 11. |
| `es-toolkit@>=1.26.0 <1.53.1` -> `^1.53.1` | es-toolkit security advisory (< 1.53.1) | Lifts transitive es-toolkit within the 1.x line. | Its parent resolves 1.53.1 or later. |
| `semver@>=6.0.0 <6.3.2` -> `^6.3.2` and `semver@>=7.0.0 <7.8.6` -> `^7.8.6` | GHSA-rfgr-cjwv-66j6 | Keeps each semver major line on its patched ReDoS release. | Parents resolve patched semver releases without overrides. |
| `js-yaml@>=4.0.0 <4.3.3` -> `^4.3.3` | GHSA-2xrw-5p2q-h55j | Keeps transitive js-yaml 4 on its patched release. | Parents resolve 4.3.3 or later. |
| `vite-prerender-plugin>node-html-parser` -> `^9.1.0`, `css-what@>=2.0.0 <8.1.0` -> `^8.1.0`, `domutils@>=1.0.0 <=4.0.2` -> `^4.1.0` | css-what and domutils DoS advisories | `vite-prerender-plugin` (through `@preact/preset-vite` in `@castkit/slatecast`) pulls `node-html-parser` 6 -> `css-select` 5 -> `css-what` 6 and `domutils` 3. Lifting `node-html-parser` to 9.1.0 brings `css-select` 7 with `css-what` 8 and `domutils` 4. | `@preact/preset-vite` / `vite-prerender-plugin` declares `node-html-parser` 9+ with patched `css-what` and `domutils`. |
| `undici@>=6.0.0 <6.29.1` -> `^6.29.1` | Several, fixed in 6.29.1 | node-gyp resolved 6.29.0. | node-gyp resolves 6.29.1 or later. |
| `undici@>=7.0.0 <7.30.1` -> `^7.30.1` | Several, fixed in 7.30.1 | `@electron/get` resolved 7.30.0. | `@electron/get` resolves 7.30.1 or later. |
| `source-map-js@<1.2.2` -> `^1.2.2` | GHSA-68fv-2mgg-jv7q | PostCSS and `@tailwindcss/node` resolved 1.2.1. | They resolve 1.2.2 or later. |
| `vitest>vite` -> `^8.3.7` | Several, fixed in 8.3.7 | Vitest's own vite dependency stayed on an older 8.x release. Scoped to Vitest's dependency because a version-range selector also rewrote the `vite` peer ranges of Storybook, `@vitest/mocker`, and Preact's plugins, which gave false unmet-peer warnings for slatecast's vite 7. | The lockfile resolves 8.3.7 or later without it. |
| `satori>fflate` -> `0.7.5` | GHSA-px8p-9vwx-vf98 | Satori 0.56.1 pins fflate exactly to 0.7.3. 0.7.5 is a patch release on the same line, so Satori itself, and its local patch, stay unchanged. | Satori depends on fflate 0.7.5 or later. |
| `@scalar/types>zod` -> `^4.6.6` | Zod collection memory exhaustion, fixed in 4.6.6 | `@scalar/types` 0.16.0 declares `zod ^4.3.5` and resolved 4.4.3. This stays inside its declared range. | It resolves 4.6.6 or later. |

glob 14 and minimatch 11 are new majors for their parents. The parents call `glob`,
`globSync`, the `minimatch()` function, and `new Minimatch(...).match(path, partial)`
with `flipNegate`. The new majors keep all of these. They removed `makeRe`,
`Minimatch#regexp`, `AST`, `matchOne`, `slashSplit`, and `debug`, and none of the
parents calls them. `@electron/asar` 4 calls `glob(dir, { windowsPathsNoEscape, dot })` and
`minimatch(file, unpack, { matchBase: true })`, both supported. `pnpm lint` exercises ESLint's
matching, and CI's desktop packaging jobs exercise `@electron/asar`.

Charcuterie made the same glob, minimatch, source-map-js, and undici decisions in its
[dependency security notes](https://github.com/Sawtaytoes/charcuterie/blob/master/docs/dependency-security.md).

## Glob 7 callers patched for glob 14

Glob 14 exports named functions and returns Promises; glob 7 was a callback function.
Two tracked patches adapt its remaining glob 7 callers without changing their behavior:

- `patches/electron-installer-common@0.10.4.patch` replaces `promisify(require('glob'))`
  with glob 14's promise `glob`, and drops the unused `promisify` import, in `installer.js` (moving the built `.deb`) and
  `readmetadata.js` (finding a macOS `Resources` folder).
- `patches/rimraf@2.6.3.patch` wraps glob 14 in the callback, `sync`, and `hasMagic`
  calls that `rimraf` 2.6 makes. `temp`, which `electron-winstaller` uses for its
  working folders, depends on it.

Remove each patch when its parent declares glob 14. CI's desktop packaging jobs build the
`.deb` and Squirrel installers whenever `pnpm-lock.yaml` changes.

## Additional December security updates

Scoped overrides raise vulnerable cross-spawn 7 to 7.1 (Windows command injection),
ws 8 to 8.23 (unbounded automatic pong memory exhaustion), and ip-address to 10.7.4
(quadratic parsing). Direct Hono, its Node adapter, and React Router ranges also require
their patched releases.

## Native header extraction with tar 8

The only tar caller is node-gyp 12.4.0 through Electron rebuild. Its local-file
extraction already works with tar 8, but its download path passes the result of
`tar.extract()` to Node's `pipeline()` as a writable stream. Tar 8 instead returns
a Promise and requires an `input` or `file` option. Node's WebStreams support does
not bridge that API change.

The tracked `patches/node-gyp@12.4.0.patch` makes the pipeline destination an async
consumer that passes its source as `input` and drains it through EOF, even when tar
stops at its end marker. The checksum transform, header filter,
strip count, extraction directory, and warning handler remain in place. A scoped
`node-gyp@12.4.0>tar` override selects tar 8.2.3; the Satori patch is unchanged.
Remove the patch when node-gyp supports tar 8 directly.

`pnpm check:dependency-security` exercises the actual patched installer with an
offline archive: local-file and streamed downloads, header and gypi contents,
excluded README content, parent directories, a long PAX path, installVersion, and
bad-checksum rejection and interrupted downloads after the archive end with rollback.
Desktop packaging and native rebuild checks
remain integration gates.
