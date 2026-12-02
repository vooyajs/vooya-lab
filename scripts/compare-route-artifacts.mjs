// Opt-in source-package experiment. The checked-out Lab keeps its registry lock.
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repository = fileURLToPath(new URL("..", import.meta.url));
if (!process.argv[2]) throw new Error("Pass the path to a Vooya Core Git checkout.");
const coreCheckout = resolve(process.argv[2]);
const directory = realpathSync(mkdtempSync(join(tmpdir(), "vooya-lab-route-artifacts-")));
const core = join(directory, "core"), lab = join(directory, "lab"), packs = join(lab, ".source-packs");
const web = join(lab, "apps/web");
function run(command, args, cwd, capture = false) {
  return execFileSync(command, args, { cwd, encoding: "utf8", stdio: capture ? "pipe" : "inherit" });
}
function checkout(repo, destination) {
  mkdirSync(destination);
  const archive = join(destination, "sources.tar");
  const commit = run("git", ["rev-parse", "HEAD"], repo, true).trim();
  run("git", ["archive", commit, "-o", archive], repo);
  run("tar", ["-xf", archive], destination);
  rmSync(archive);
  return commit;
}

try {
  const coreHead = checkout(coreCheckout, core);
  const labHead = checkout(repository, lab);
  mkdirSync(packs);
  console.log(`Core ${coreHead}, Lab ${labHead}, Node ${process.version}`);
  run("npm", ["ci", "--no-fund", "--no-audit"], core);
  run("npm", ["run", "build:core"], core);
  for (const name of ["vite", "vue"]) run("npm", ["run", "build", "--workspace", "@vooya/" + name], core);
  const overrides = [];
  for (const name of ["compiler", "core", "provider-rust", "build-core", "vite", "vue"]) {
    const [packed] = JSON.parse(run("npm", ["pack", "--json", "--pack-destination", packs], join(core, "packages", name), true));
    overrides.push(`  "@vooya/${name}": "file:./.source-packs/${packed.filename}"`);
  }
  appendFileSync(join(lab, "pnpm-workspace.yaml"), "\noverrides:\n" + overrides.join("\n") + "\n");
  run("pnpm", ["install", "--no-frozen-lockfile", "--prefer-offline"], lab);

  const { compareRoutes } = await import(pathToFileURL(join(lab, "scripts/measure-route-artifacts.mjs")).href);
  run("pnpm", ["validate:cases"], lab);
  for (const [mode, config] of [["aggregate", "vite.config.ts"], ["isolated", "vite.route-artifacts.config.ts"]]) {
    if (mode === "isolated") {
      // A direct import of the baseline bindings would mask a broken split build.
      rmSync(join(lab, ".vooya/wasm"), { recursive: true });
    }
    const out = join(directory, mode);
    run("pnpm", ["exec", "vite", "build", "--config", config, "--base", "/lab/", "--outDir", out], web);
    const report = await compareRoutes({ web, out, mode });
    console.log(JSON.stringify(report));
  }
  run("pnpm", ["typecheck"], lab);
} finally {
  if (process.env.VOOYA_KEEP_LAB_ARTIFACT_FIXTURE) console.log("Kept fixture at " + directory);
  else rmSync(directory, { recursive: true, force: true });
}
