# CoreBench

CoreBench measures how quickly your browser runs two small CPU workloads. Use it to compare power modes, browsers or machines under similar conditions. Each result includes its own single-worker reference.

## Run a comparison

1. Close background tasks you can spare. Use the same power settings, browser build and worker count for repeat runs.
2. Choose a worker comparison and sample length. **Run benchmark** starts high CPU use. Quick takes about 4 seconds and Extended about 13 seconds with parallel testing.
3. Keep the tab visible. Use **Stop** at any time. Hiding the page or leaving this tool ends the run and stops its workers. The most recent complete run stays visible if you stop a later run.
4. Read the median million rounds per second or million pixels per second. The multiplier beside each test compares its parallel median to its single-worker median. Open **Trial measurements** to check consistency.
5. Select **Set baseline** and run again to see percentage changes at the same settings. **Export JSON** saves the raw samples. **Load baseline** reads a previous result locally and checks its format. Match the worker count and sample length to compare. Results otherwise last only until you leave the tool.

## What gets timed

Each row begins with a 150 ms warm-up, excluded from reported rates. Quick mode runs three 250 ms trials per row and Extended runs five 600 ms trials. The default uses up to four workers. The optional maximum is the smaller of eight and the browser's logical processor count. With one reported processor, only single-worker rows run. With no reported count the comparison uses two workers.

- **Integer mixing** applies 16,384 dependent 32-bit mixing rounds per batch. A round consists of an addition, xor shifts and two integer multiplications.
- **Mandelbrot** computes a 64 × 64 tile using JavaScript double precision. Each pixel is iterated until its squared magnitude exceeds four or it reaches 48 iterations. A rolling integer checksum consumes every pixel's iteration count.

Each worker alternates between two deterministic inputs. It checks every completed batch against a fixed checksum. A failed check, worker error or timeout invalidates the run. Each trial measures the time from the first dispatch until the last reply arrives. It includes worker scheduling, checksum checks and message overhead. A worker finishes the batch it began, so the actual time can be longer than the target.

The trial rate in millions per second equals the total completed batches across workers times units per batch, divided by elapsed milliseconds and by 1,000. The tool reports the median of these trial rates. A baseline change is 100 times the ratio of new to previous medians, minus 100.

## Interpretation

The numbers describe this browser's JavaScript performance under current conditions. JIT compilation, CPU frequency, foreground scheduling, power limits and other programs affect them. The OS can schedule multiple workers on one core. Treat large differences between trials or a speedup above the worker count as reasons to repeat the run. There is no universal CPU score. Compare the same workload and CoreBench version.

CoreBench creates local Web Workers from a blob URL. Browser policies blocking workers can prevent the test from running. The JSON contains timing data, batch counts, test settings, the reported logical CPU count and completion time. Exported data can be edited and imported results should be treated as user-supplied measurements.
