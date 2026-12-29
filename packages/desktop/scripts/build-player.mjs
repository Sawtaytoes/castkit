// Build the native music player (`player/`, Rust) and put it where the app and
// the packager look for it: `player/bin/<platform>-<arch>/`. With no argument
// it builds for this computer; name architectures to build others the
// installed Rust toolchain supports, for example `arm64 x64` on a Mac.
import { execFileSync } from "node:child_process"
import { copyFileSync, mkdirSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const playerDirectory = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "player",
)
const rustTargets = {
  "win32-x64": "x86_64-pc-windows-msvc",
  "linux-x64": "x86_64-unknown-linux-gnu",
  "linux-arm64": "aarch64-unknown-linux-gnu",
  "darwin-x64": "x86_64-apple-darwin",
  "darwin-arm64": "aarch64-apple-darwin",
}
const fileName = `castkit-player${process.platform === "win32" ? ".exe" : ""}`
const requested = process.argv.slice(2)
const architectures =
  requested.length > 0 ? requested : [process.arch]

architectures.forEach((architecture) => {
  const name = `${process.platform}-${architecture}`
  const target = rustTargets[name]
  if (!target) {
    throw new Error(`The player has no build for ${name}.`)
  }
  execFileSync(
    "cargo",
    ["build", "--release", "--locked", "--target", target],
    { cwd: playerDirectory, stdio: "inherit" },
  )
  const outputDirectory = join(playerDirectory, "bin", name)
  mkdirSync(outputDirectory, { recursive: true })
  copyFileSync(
    join(
      playerDirectory,
      "target",
      target,
      "release",
      fileName,
    ),
    join(outputDirectory, fileName),
  )
  console.info(`Built player/bin/${name}/${fileName}`)
})
