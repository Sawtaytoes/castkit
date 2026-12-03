import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import path from "node:path"
import { Readable } from "node:stream"
import { after, mock, test } from "node:test"
import { fileURLToPath } from "node:url"
import { gunzipSync } from "node:zlib"

// Resolve the same installer Electron Forge uses, rather than another root copy.
const desktopRequire = createRequire(
  new URL(
    "../packages/desktop/package.json",
    import.meta.url,
  ),
)
const cliRequire = createRequire(
  desktopRequire.resolve(
    "@electron-forge/cli/package.json",
  ),
)
const coreRequire = createRequire(
  cliRequire.resolve("@electron-forge/core"),
)
const rebuildRequire = createRequire(
  coreRequire.resolve("@electron/rebuild"),
)
const installerRequire = createRequire(
  rebuildRequire.resolve("node-gyp"),
)
const archivePath = fileURLToPath(
  new URL(
    "./fixtures/node-gyp-headers.tgz",
    import.meta.url,
  ),
)
const archive = await readFile(archivePath)
const streamArchive = gunzipSync(archive)
const trailer = Buffer.alloc(65536)
const downloadArchive = Buffer.concat([
  streamArchive,
  trailer,
])
let isDownloadInterrupted = false
const library = Buffer.from(
  "offline Windows import library\n",
)
const checksum = (data) =>
  createHash("sha256").update(data).digest("hex")
let isChecksumInvalid = false

mock.method(
  installerRequire("./download.js"),
  "download",
  async (_gyp, url) => {
    const filename = new URL(url).pathname.split("/").at(-1)
    if (filename === "SHASUMS256.txt") {
      return {
        status: 200,
        text: async () =>
          [
            `${isChecksumInvalid ? "0".repeat(64) : checksum(downloadArchive)}  node-v26.0.0-headers.tar.gz`,
            ...["x64", "x86", "arm64"].map(
              (arch) =>
                `${checksum(library)}  win-${arch}/node.lib`,
            ),
          ].join("\n"),
      }
    }
    assert.ok(
      filename === "node-v26.0.0-headers.tar.gz" ||
        filename === "node.lib",
      `Unexpected fixture download: ${filename}`,
    )
    if (filename === "node.lib") {
      return { status: 200, body: Readable.from([library]) }
    }
    // tar may stop at its end marker before the download reaches EOF.
    return {
      status: 200,
      body: Readable.from(
        (async function* () {
          yield streamArchive
          await new Promise((resolve) =>
            setTimeout(resolve, 20),
          )
          if (isDownloadInterrupted)
            throw new Error("fixture download interrupted")
          yield trailer
        })(),
      ),
    }
  },
)
const install = installerRequire("./install.js")
after(() => mock.restoreAll())

async function withInstaller(isLocal, run) {
  const devDir = await mkdtemp(
    path.join(tmpdir(), "castkit-node-gyp-"),
  )
  let isRollbackCalled = false
  const gyp = {
    devDir,
    opts: {
      target: "26.0.0",
      ...(isLocal ? { tarball: archivePath } : {}),
    },
    package: { installVersion: 11 },
    commands: {
      remove: async () => {
        isRollbackCalled = true
        await rm(path.join(devDir, "26.0.0"), {
          recursive: true,
        })
      },
    },
  }
  try {
    await run(gyp, () => isRollbackCalled)
  } finally {
    await rm(devDir, { recursive: true })
  }
}

for (const isLocal of [true, false]) {
  test(`${isLocal ? "local" : "downloaded"} native headers retain filtering and archive paths`, async () => {
    isChecksumInvalid = false
    isDownloadInterrupted = false
    await withInstaller(
      isLocal,
      async (gyp, hasRolledBack) => {
        await install(gyp, ["26.0.0"])
        const root = path.join(gyp.devDir, "26.0.0")
        assert.equal(
          await readFile(
            path.join(root, "include/node/node.h"),
            "utf8",
          ),
          "// native header\n",
        )
        assert.equal(
          await readFile(
            path.join(root, "include/node/config.gypi"),
            "utf8",
          ),
          "{}\n",
        )
        assert.equal(
          await readFile(
            path.join(
              root,
              `include/node/${"long-name-".repeat(15)}.h`,
            ),
            "utf8",
          ),
          "// long PAX path\n",
        )
        await assert.rejects(
          readFile(path.join(root, "README.md")),
          { code: "ENOENT" },
        )
        assert.equal(
          await readFile(
            path.join(root, "installVersion"),
            "utf8",
          ),
          "11\n",
        )
        assert.equal(hasRolledBack(), false)
      },
    )
  })
}

test("a downloaded archive with a bad checksum is rejected and rolled back", async () => {
  isChecksumInvalid = true
  await withInstaller(false, async (gyp, hasRolledBack) => {
    await assert.rejects(
      install(gyp, ["26.0.0"]),
      /checksum.*not match remote/,
    )
    assert.equal(hasRolledBack(), true)
    await assert.rejects(
      readFile(
        path.join(gyp.devDir, "26.0.0/installVersion"),
      ),
      { code: "ENOENT" },
    )
  })
})

test("an interrupted download after the archive end is rejected and rolled back", async () => {
  isChecksumInvalid = false
  isDownloadInterrupted = true
  await withInstaller(false, async (gyp, hasRolledBack) => {
    await assert.rejects(
      install(gyp, ["26.0.0"]),
      /fixture download interrupted/,
    )
    assert.equal(hasRolledBack(), true)
  })
})
