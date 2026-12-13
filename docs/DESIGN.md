# Relay console

The worker pool is a live map of one local queue. An operator can start with an example, watch a worker claim it, inspect the result, and recover a failed attempt from the same screen.

## Identity and artwork

The [Relay mark](../public/relay-mark.svg) uses a broken orange R on a 36 × 34 grid. Its angled strokes repeat in the traces between the queue and the worker slots. The [wordmark](../public/relay-wordmark.svg) uses the same symbol beside the product name.

The [queue](../public/queue-device.svg) and [results disk](../public/result-disk.svg) are original SVG illustrations. Their edges, vents and inset lights use reusable SVG shapes. The two devices sit over an SVG circuit in [WorkerPool.tsx](../src/components/WorkerPool.tsx). HTML controls above the circuit keep labels sharp and focusable as the diagram changes size.

| Role | Color | Use |
| --- | --- | --- |
| Work surface | `#101113` | Page background |
| Panel | `#191a1d` | Queue, inspector and metrics |
| Orange | `#ff8a42` | Primary action, active tabs and input path |
| Mint | `#5dd6a7` | Completed work and result path |
| Coral | `#ff8378` | Dead letters and errors |
| Gold | `#eac36d` | Retry and pause states |

DM Sans carries the controls and job names. IBM Plex Mono distinguishes IDs, timestamps, capacity labels and payloads. Both fonts and all artwork are bundled locally.

## Reading the diagram

- **Queued** filters the list to jobs waiting for their first or next claim in the queued state. Scheduled retries have their own filter.
- **Worker pool** draws one position per concurrency slot. Each active attempt gets a lit path. Selecting an active slot opens the matching job when it is present in the latest 500 records. The queue count includes older jobs.
- **Concurrency** accepts 1–8. Lowering it while the queue is busy leaves surplus slots marked **Draining** until active work finishes. Slot numbers describe capacity positions. Threads are created for individual attempts.
- **Pause queue** stops new claims. Any work already running continues.
- **Completed** filters the list to jobs with a saved result.

The segmented meter partitions all stored jobs into completed, dead and other states. **All time** explains the figures and breaks down the remaining jobs. The success percentage uses only completed jobs and dead letters.

## Working with the queue

An empty queue offers editable examples for all three processors. Opening one leaves the database untouched. **Run demo batch** creates six real jobs and keeps the whole queue visible.

Column headings sort the ledger. Compact layouts offer native sort and status controls. Search matches a job name, ID, processor code or displayed processor name. The inspector opens beside the ledger on desktop and above it on narrow screens. A failed detail request stays visible until the operator explicitly retries it. Changing records immediately hides the previous record's actions.

Press **?** for shortcuts, **N** for a new job and **/** to focus search. **Escape** clears an active search or closes a dialog or inspector. Inspector tabs support Left, Right, Home and End. State labels supplement the signal colors. Reduced motion disables the moving packets, slot pulse and transitions.

## Captures

After `npm run build`, run `npm run test:browser` to regenerate the [retry timeline](screenshot.png), [mobile inspector](screenshot-mobile.png), [320px recovery view](screenshot-mobile-narrow.png) and [detail error](screenshot-inspector-error.png).

`npm run test:browser -- --record-motion` also captures the [dashboard](screenshot-dashboard.png) and [walkthrough](motion-demo.webm) against a fresh temporary database. The walkthrough runs the built-in batch and adds a hash chain to show the live worker path. IDs, timestamps, progress and durations vary between runs. Set `RELAY_CAPTURE_DIR` to also save 1440 × 960 and 390 × 844 viewport PNGs there.
