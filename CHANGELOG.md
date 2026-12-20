# PipelineLens changelog

## 0.1.0

- Open a GitHub Actions workflow as a live graph beside its YAML, or start a new workflow from the Command Palette.
- Jump from a job or step to its definition. Add jobs, rename them, append shell steps and edit dependencies with a YAML preview before applying changes.
- Find cycles, unknown jobs, duplicate dependencies and missing runners in the graph and VS Code’s Problems panel.
- Compare median job duration and failures across the five most recent completed runs of a public GitHub workflow.
- Import energy reports and add a CI check that compares repeated measurements against a configurable threshold. The bundled Python tool can also collect samples from Linux powercap counters.
