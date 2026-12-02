import { fileURLToPath } from "node:url";
import { vooya } from "@vooya/vite";
import { defineConfig, mergeConfig } from "vite";
import lab, { labDependencies, labWebSysFeatures } from "./vite.config.ts";

// This opt-in configuration runs against packed Core sources in a clean Lab.
// Keep the regular application's pinned registry graph and Vite entry intact.
export default defineConfig({
  ...mergeConfig(lab, {
    // The Browser Compiler's local preview mounts the Rspack summary component.
    resolve: { alias: {
      "../../../../.vooya/wasm": fileURLToPath(new URL("../../.vooya/artifacts/rspack/wasm", import.meta.url)),
    } },
  }),
  plugins: [
    ...lab.plugins!.filter(plugin => !(plugin && "name" in plugin && plugin.name === "vooya")),
    vooya({ rust: { artifacts: {
      workflow: { sourceRoot: "cases/state/workflow-replay/src" },
      bevy: {
        sourceRoot: "cases/simulation/bevy-world-inspector/src",
        dependencies: { bevy_ecs: labDependencies.bevy_ecs },
      },
      rspack: { sourceRoot: "cases/bundlers/rspack/src" },
      rolldown: { sourceRoot: "cases/bundlers/rolldown/src" },
      scatter: {
        sourceRoot: "cases/examples/scatter-plot/src",
        dependencies: { rstar: labDependencies.rstar },
        webSysFeatures: labWebSysFeatures,
      },
      logs: { sourceRoot: "cases/data/log-atlas/src", dependencies: { regex: labDependencies.regex } },
      mesh: {
        sourceRoot: "cases/geometry/mesh-clinic/src",
        dependencies: { tobj: labDependencies.tobj },
      },
      vector: {
        sourceRoot: "cases/geometry/vector-tile-forge/src",
        dependencies: {
          geo: labDependencies.geo,
          geojson: labDependencies.geojson, earcutr: labDependencies.earcutr,
        },
      },
      surgeon: {
        sourceRoot: "cases/tools/source-surgeon/src",
        dependencies: { syn: labDependencies.syn, prettyplease: labDependencies.prettyplease },
      },
    } } }),
  ],
});
