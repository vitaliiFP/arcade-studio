# React and Vue benchmark

Run both production builds, install Chromium and start the benchmark.

```sh
pnpm build
pnpm exec playwright install chromium
pnpm benchmark
```

Set `PLAYWRIGHT_USE_SYSTEM_CHROME=1` to use installed Chrome. The script launches both production preview servers and uses the same built-in five-entity fixture, browser, 1440 × 900 viewport and device pixel ratio. It alternates the starting framework across three rounds. Each round warms up on five selection/edit pairs, then retains 30 samples per action. It verifies the actual selection and authored revision. Each measurement starts at the DOM click or Enter event and ends on the second animation frame callback. This includes frame scheduling, so it is a presentation latency proxy and does not isolate framework work.

## Measured local baseline

| Editor | Selection median / p95 | Inspector median / p95 | JS + CSS gzip |
| --- | --- | --- | --- |
| React | 31.3 / 31.7 ms | 25.5 / 27.3 ms | 306.9 KiB |
| Vue | 31.5 / 33.0 ms | 25.7 / 27.8 ms | 264.1 KiB |

The [raw measurements](performance-results.json) include browser and platform, each sample, median and p95, and raw/gzip sizes of all emitted JavaScript and CSS files. The file total includes lazy chunks and is an upper bound for assets a browsing session might download. Measure on more devices and workloads before drawing conclusions about a framework. The Playwright suite also checks repeated preview transitions, Canvas reuse and authored scene restoration.

## Collision optimization

The collision profile uses 400 deterministic bodies arranged in 200 pairs, with circles, boxes, opposing masks and swept motion. It measures CPU time spent inside the fixed-step runtime. Rendering, browser frame pacing and project construction are outside the measured interval. Each fresh world runs 120 steps. The first three trials warm up the engine. The profile retains 15 trial means and compares their median and p95.

The optimized runtime sweeps conservative bounds to skip pairs that cannot make contact. It restores pair order before evaluating narrow-phase contacts and gameplay actions. Small scenes and graphs with position-changing nodes keep exhaustive enumeration. The benchmark scene measures a spatially sparse workload. Dense scenes can still contain a quadratic number of candidate pairs.

| Runtime | Median step | p95 step | Contacts |
| --- | --- | --- | --- |
| [Before](profiles/collisions-before.json) | 3.458 ms | 3.498 ms | 200 |
| [After](profiles/collisions-after.json) | 0.081 ms | 0.089 ms | 200 |

The median was 42.8 times faster on this fixture. Both builds produced the same final position checksum (`600600`).

Run the profiles from a checkout with the baseline commit in its history.

```sh
node scripts/profile-collisions.mjs /tmp/arcade-collisions-before.json 381e71b
node scripts/profile-collisions.mjs /tmp/arcade-collisions-after.json
```

Both builds must produce 200 contacts. The raw files also record the final position checksum.

The architecture refactor was rechecked with the same fixture. The median was 0.090 ms per step, with the same 200 contacts and position checksum. The table above records the original optimization experiment.
