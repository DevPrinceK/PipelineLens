# PipelineLens

Open a GitHub Actions workflow in VS Code and run **PipelineLens: Open Workflow Graph**. Each card represents a job. Arrows follow `needs`; steps appear in execution order when you select a job. Double-click a job or select a step to jump to the corresponding YAML.

## Edit a workflow

Drag from the bottom port of one job to the top of another to make the second job depend on the first. Select a job to remove a dependency, change its display name or append a shell step. Use **+ Job** to create a job or **PipelineLens: New Workflow** to start an unsaved file. Save workflows under `.github/workflows/`.

Review the YAML change before applying it. Edits go into the open document, so you can undo them or close without saving. Dragging a card without connecting its ports changes only its position on screen.

The editor targets ordinary block mappings with single-line `needs` values. Edit anchored or multiline dependencies and inline job mappings in YAML instead. Removing the last dependency leaves `needs: []`.

## Inspect dependencies

While the graph is open, PipelineLens reports unknown or repeated dependencies, cycles, invalid job IDs and missing runners in the graph and VS Code's Problems panel. Select a note to see the job in YAML. An indirect path between two already connected jobs is informational: the direct link may be needed for the downstream job to read an output.

## Compare recent runs

Choose **Run history** in a trusted workspace. Enter a public GitHub repository as `owner/repository`. PipelineLens sends the repository and workflow filename to `api.github.com` and fetches up to five completed runs, across branches. It sends no YAML or credentials. GitHub's anonymous rate limit applies.

Cards show median job duration and the number of failures (including timeouts) out of the matched samples. Skipped or cancelled jobs, matrices, duplicate names and non-exact name matches are excluded. History is a snapshot, not a prediction for unsaved edits.

## Run locally

Use Node.js 22 and VS Code 1.96 or later. Run `npm ci`, then press F5 in VS Code. In the extension development window, open `release.yml` and run the command. Change `needs` in the editor to see the graph update before saving.

The graph describes the workflow file. It does not expand matrices, follow reusable workflows, evaluate conditions or run commands.

Run `npm run check` for TypeScript checks and `npm test` for the parser and layout tests.
