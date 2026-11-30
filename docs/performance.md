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
| React | 31.4 / 31.8 ms | 26.2 / 27.2 ms | 301.2 KiB |
| Vue | 31.6 / 32.2 ms | 26.4 / 27.6 ms | 258.2 KiB |

The [raw measurements](performance-results.json) include browser and platform, each sample, median and p95, and raw/gzip sizes of all emitted JavaScript and CSS files. The file total includes lazy chunks and is an upper bound for assets a browsing session might download. Measure on more devices and workloads before drawing conclusions about a framework. The Playwright suite also checks repeated preview transitions, Canvas reuse and authored scene restoration.
