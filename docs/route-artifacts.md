# Workflow Replay and Bevy route artifacts

Workflow Replay exercises a small Rust Store. Bevy World Inspector creates a
headless Bevy ECS world. This production comparison loads both existing Vue
pages through the gallery's hash router and measures the WASM their Stores
actually request. The default Lab build still uses its published alpha graph
and its shared Rust entry.

## Reproduce

Use a local Vooya Core Git checkout that implements Vite's `rust.artifacts`
option. Both repositories are read at their current commits into a temporary
directory. The command builds and packs six Core packages, installs them in the
temporary Lab, builds the full production site twice and visits both routes in
Chromium. It also validates the case specifications and runs the Lab typecheck.
The registry declarations and lockfile in the working Lab stay intact.

On macOS or Linux, install Node, npm, pnpm 10.29.2, Rust with the
`wasm32-unknown-unknown` target, wasm-bindgen CLI 0.2.115 and the Chromium
browser used by Playwright 1.55.0. From this Lab checkout run:

```sh
node scripts/compare-route-artifacts.mjs /path/to/vooya
```

Each JSON row records the captured Chromium response body size, emitted file
size, and size after local gzip compression. Set
`VOOYA_KEEP_LAB_ARTIFACT_FIXTURE=1` to inspect the temporary build and its
`isolated/vooya-artifacts.json` manifest.

## Observed payloads

The source graph used Vooya Core `ab34020f` with Lab gallery sources at
`7fe3d9a` on macOS arm64, Node 22.22.0, Vite 8.2.1, Vue 3.5.41, Rust/Cargo
1.94.0, wasm-bindgen 0.2.115 and Chromium 140.0.7339.16. Both builds used the
same six tarballs. The original case entry and dependencies were preserved
in the aggregate build. The opt-in configuration gives each of the nine
existing Rust cases its own Cargo build and supplies its crate dependencies.
The Browser Compiler's local preview uses the Rspack case's component bindings.
The experiment removes the aggregate bindings before the per-case build.

| Configuration | Workflow first visit, body bytes | First switch to Bevy, additional body bytes | Gzip bytes for the two requests |
| --- | ---: | ---: | --- |
| Aggregate | 2,296,455 | 0 | 782,815 at entry |
| Per case | 59,136 | 491,412 | 21,732 at entry, then 161,278 |

These are Rust/WASM payloads on a local preview served under `/lab/`. Full
page transfer also includes the HTML, application JavaScript, styles and other
assets. Gzip values describe locally compressed files. The measured preview
delivered the uncompressed WASM response bodies. Use the printed rows for a
new checkout; independent builds can produce different hashes and byte counts.

The same Vite run reported 37 seconds for the full aggregate build and 2
minutes 17 seconds for the full per-case build. The second build compiled nine
separate Cargo units. These timings include bundling with the local dependency
caches available on that machine.

In the per-case build the initial route fetched the Workflow artifact. Only
after navigation did Chromium request Bevy's runtime JavaScript and WASM.
Workflow advanced from Draft to Review. Bevy grew from 24 to 25 entities.
Returning to Workflow restored a fresh Draft, and revisiting Bevy restored
24 entities. Both transitions stayed in the same document and reused the
downloaded modules.

The captured behavior applies to these two Vite/Vue routes. The experiment
does not measure all nine routes, heap reclamation, cold Internet latency or
deployment of the source packages. See the [self-hosting tracker](https://github.com/vooyajs/vooya/issues/103)
and [artifact isolation issue](https://github.com/vooyajs/vooya/issues/106).
