# Dependency security overrides

The `overrides` in `pnpm-workspace.yaml` move transitive packages to patched releases
when the package that depends on them has not published a fix. Each one is scoped as
narrowly as the advisory allows. Remove an override once the lockfile resolves a patched
version without it.

| Override | Advisory | Why it is needed | Remove when |
| --- | --- | --- | --- |
| `glob@>=9.0.0 <14.0.6` -> `^14.0.6` | GHSA-3g3m-2fjr-6pw4; GHSA-qxr8-q827-836c | The newer advisory requires glob 14.0.6. Storybook's docgen plugin and the root `rimraf` 6 declare glob 13, and `@electron/asar` 4 (through `@electron/packager` and `@electron/universal`) declares an older major. | All three parents declare glob 14. |
| `minimatch@>=7.0.0 <11.0.8` -> `^11.0.8` | GHSA-g3hv-75wg-m249; GHSA-cf2h-pxjq-68xw and subsequent fixes | Keep the current security floor at minimatch 11.0.8. ESLint, `@eslint/config-array`, `typescript-eslint`, and `@electron/asar` declare minimatch 10. | Its parents declare minimatch 11. |
| `undici@>=6.0.0 <6.29.1` -> `^6.29.1` | Several, fixed in 6.29.1 | node-gyp resolved 6.29.0. | node-gyp resolves 6.29.1 or later. |
| `undici@>=7.0.0 <7.30.1` -> `^7.30.1` | Several, fixed in 7.30.1 | `@electron/get` resolved 7.30.0. | `@electron/get` resolves 7.30.1 or later. |
| `source-map-js@<1.2.2` -> `^1.2.2` | GHSA-68fv-2mgg-jv7q | PostCSS and `@tailwindcss/node` resolved 1.2.1. | They resolve 1.2.2 or later. |
| `vitest>vite` -> `^8.1.6` | Several, fixed in 8.1.6 | Vitest's own vite dependency stayed on 8.1.2. Scoped to Vitest's dependency because a version-range selector also rewrote the `vite` peer ranges of Storybook, `@vitest/mocker`, and Preact's plugins, which gave false unmet-peer warnings for slatecast's vite 7. | The lockfile resolves 8.1.6 or later without it. |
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
`node-gyp@12.4.0>tar` override selects tar 8.1.0; the Satori patch is unchanged.
Remove the patch when node-gyp supports tar 8 directly.

`pnpm check:dependency-security` exercises the actual patched installer with an
offline archive: local-file and streamed downloads, header and gypi contents,
excluded README content, parent directories, a long PAX path, installVersion, and
bad-checksum rejection and interrupted downloads after the archive end with rollback.
Desktop packaging and native rebuild checks
remain integration gates.
