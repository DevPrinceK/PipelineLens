# PipelineLens

Open a GitHub Actions workflow in VS Code and run **PipelineLens: Open Workflow Graph**. Each card is a job. Arrows show which jobs must finish before another can start. Drag a connection to change a dependency, then review the exact YAML edit before applying it.

![The release workflow with Build feeding Unit tests and Type check, followed by Package VSIX. The inspector shows the test steps.](media/workflow.png)

## Try it with a workflow

1. Open a file under `.github/workflows/` or try [the example workflow](examples/release.yml).
2. Select the graph icon in the editor toolbar or run **PipelineLens: Open Workflow Graph** from the Command Palette.
3. Click a job to inspect its steps. Select a step to jump to the YAML, or double-click a job to find its definition.
4. Change a `needs` value in the editor. The graph updates before you save.

The graph describes the workflow file. It does not expand matrices, follow reusable workflows, evaluate conditions or run commands.

## Edit a workflow

Drag from the bottom port of one job to the top of another to make the second job depend on the first. Select a job to remove a dependency, change its display name or append a shell step. Use **+ Job** to create a job or **PipelineLens: New Workflow** to start an unsaved file. Save workflows under `.github/workflows/`.

Review the YAML change before applying it. Edits go into the open document, so you can undo them or close without saving. Dragging a card without connecting its ports changes only its position on screen.

The editor targets ordinary block mappings with single-line `needs` values. Edit anchored or multiline dependencies and inline job mappings in YAML instead. Removing the last dependency leaves `needs: []`.

## Inspect dependencies

While the graph is open, PipelineLens reports unknown or repeated dependencies, cycles, invalid job IDs and missing runners in the graph and VS Code's Problems panel. Select a note to see the job in YAML. An indirect path between two already connected jobs is informational: the direct link may be needed for the downstream job to read an output.

## Compare recent runs

Choose **Run history** in a trusted workspace. Enter a public GitHub repository as `owner/repository`. PipelineLens sends the repository and workflow filename to `api.github.com` and fetches up to five completed runs, across branches. It sends no YAML or credentials. GitHub's anonymous rate limit applies.

Cards show median job duration and the number of failures (including timeouts) out of the matched samples. Skipped or cancelled jobs, matrices, duplicate names and non-exact name matches are excluded. History is a snapshot, not a prediction for unsaved edits.

## Check energy use in CI

The optional energy check uses Python 3.10+ with the standard library. From the [repository root](https://github.com/DevPrinceK/PipelineLens), try the command below. It deliberately reports a regression (exit 1) using **simulated** measurements of 20 and 24 joules per batch:

```sh
python tools/pipelinelens.py compare examples/energy/baseline.json examples/energy/candidate.json --limit 10 --job test --out report.json
```

Open `examples/release.yml` and choose **Import energy** to load `report.json`. Select **Unit tests** to see the two medians, range and threshold. Reports are matched by job ID only. Clear or replace the report when you change the code.

To add a check to your own workflow, select a job and expand **Add energy check**. Choose **Open Python tool** and save the untitled copy as `.github/scripts/pipelinelens.py`. Ensure the runner has Python and the job checks out the repository and produces both input files. Enter their relative paths and the limit, then preview and apply the step. It writes `energy-report.json` on the runner. If you need it after the run, add an upload-artifact step with `if: always()`.

Each sample file records `workload` (fixed work per repetition), `hardware`, `scope` (what the meter covers) and `joules` (three or more positive readings). Match the first three fields exactly. Keep hardware, input size and measurement conditions fixed. The tool checks labels, not whether those conditions were actually controlled.

The report shows the change in medians. The gate compares the smallest candidate to the largest baseline and vice versa. If both changes are at or below the limit it passes (0); if both exceed it, it flags a regression (1). Otherwise it reports inconclusive (2). Input or measurement errors return 3. All nonzero exits fail a normal Actions step. This conservative range is sensitive to outliers and is not a statistical confidence interval.

On Linux with a readable [powercap](https://docs.kernel.org/power/powercap/powercap.html) zone, use `measure` to record a command. For example, run this once per revision, changing the output file:

```sh
python tools/pipelinelens.py measure --zone /sys/class/powercap/intel-rapl:0 --hardware bench-01 --workload "unit suite" --out baseline.json -- npm test
```

This measures all activity in the selected zone, including other processes. Use an isolated machine, warm up first and keep repetitions short enough to avoid counter wraparound. On other systems, supply JSON from an external meter. PipelineLens does not infer energy from YAML or duration.

## Install from a VSIX

Download the `pipelinelens-vsix` artifact from a successful [GitHub Actions run](https://github.com/DevPrinceK/PipelineLens/actions/workflows/ci.yml) and unzip it, or [build from source](#run-locally). Run **Extensions: Install from VSIX...** in VS Code and select the `.vsix` file.

## Run locally

Use Node.js 22, Python 3.10+ (available as `python`) and VS Code 1.96 or later. Run `npm ci`, then press F5 in VS Code. In the extension development window, open `release.yml` and run the command. Change `needs` in the editor to see the graph update before saving.

To build an installable extension from a fresh checkout:

```sh
npm ci
npm run package
```

The VSIX is written to the repository root. Run `npm test` and `python -m unittest discover -s tests` for the core tests. For browser tests, build first, then run `npx playwright install chromium` and `npm run test:panel`.

## Project links

[Changelog](CHANGELOG.md) · [Report an issue](https://github.com/DevPrinceK/PipelineLens/issues) · [MIT licence](LICENSE.txt)
