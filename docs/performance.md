# Performance benchmarks

Run both production builds, install Chromium and start the benchmark.

```sh
pnpm build
pnpm exec playwright install chromium
pnpm benchmark
```

Set `PLAYWRIGHT_USE_SYSTEM_CHROME=1` to use installed Chrome. The script launches both production preview servers and uses the same built-in five-entity fixture, browser, 1440 × 900 viewport and device pixel ratio. It alternates the starting framework across three rounds. Each round warms up on five selection/edit pairs, then retains 30 samples per action. It verifies the actual selection and authored revision. Each measurement starts at the DOM click or Enter event and ends on the second animation frame callback. This includes frame scheduling, so it is a presentation latency proxy and does not isolate framework work.

## React and Vue production builds

| Editor | Selection median / p95 | Inspector median / p95 | JS + CSS gzip |
| --- | --- | --- | --- |
| React | 31.5 / 32.2 ms | 26.3 / 28.8 ms | 315.1 KiB |
| Vue | 31.6 / 32.3 ms | 26.1 / 28.5 ms | 272.2 KiB |

The [raw measurements](performance-results.json) include browser and platform, each sample, median and p95, and raw/gzip sizes of all emitted JavaScript and CSS files. The file total includes lazy chunks and is an upper bound for assets a browsing session might download. Measure on more devices and workloads before drawing conclusions about a framework. The Playwright suite also checks repeated preview transitions, Canvas reuse and authored scene restoration.

## Moving sprite rendering

The fixture submits complete frames with identical moving sprites to the shared PixiJS adapter. Each workload runs three times in a fresh browser page, warms up for one second and records at least 2.4 seconds of frames. This run used headless Chrome 158.0.8127.89 on an Apple M3 Pro, WebGL2, a 1440 × 900 viewport, and device pixel ratio 1.

Frame time is the interval between animation frame callbacks. FPS is the number of sampled intervals divided by their elapsed time. Submission includes frame construction, reconciliation and the synchronous render call. It does not directly measure GPU execution time. The fixture isolates rendering and bypasses gameplay entity limits and collision processing.

| Sprites | FPS before → after | Frame p95 before → after | Frame median after | Submission median before → after |
| --- | --- | --- | --- | --- |
| 100 | 60.0 → 60.0 | 16.7 → 16.7 ms | 16.7 ms | 1.7 → 1.6 ms |
| 1,000 | 60.0 → 60.0 | 16.8 → 16.7 ms | 16.7 ms | 5.5 → 4.1 ms |
| 5,000 | 23.9 → 57.9 | 50.1 → 16.8 ms | 16.7 ms | 42.5 → 13.8 ms |
| 10,000 | 8.6 → 45.8 | 133.3 → 33.4 ms | 16.7 ms | 115.2 → 21.6 ms |

The baseline moved every display object to the end of the container on each frame. The updated adapter keeps separate sprite and text layers and moves a child only when its authored index changes. This preserves draw order and avoids repeated reordering when IDs and order stay stable. Dense insertion and reordering still carry a cost.

The [baseline samples](profiles/rendering-before.json) and [updated samples](profiles/rendering-after.json) include raw frame intervals, submission times, run order, renderer and device metadata.

```sh
pnpm benchmark:render /tmp/arcade-rendering-before.json cf22e12
pnpm benchmark:render /tmp/arcade-rendering-after.json
```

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

The current runtime produced 200 contacts with a 0.088 ms median and 0.099 ms p95 per step. [Current samples](profiles/collisions-current.json)
