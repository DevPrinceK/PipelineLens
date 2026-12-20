# PipelineLens

Open a GitHub Actions workflow in VS Code and run **PipelineLens: Open Workflow Graph**. Each card represents a job. Arrows follow `needs`; steps appear in execution order when you select a job. Double-click a job or select a step to jump to the corresponding YAML.

## Run locally

Use Node.js 22 and VS Code 1.96 or later. Run `npm ci`, then press F5 in VS Code. In the extension development window, open `release.yml` and run the command. Change `needs` in the editor to see the graph update before saving.

The graph describes the workflow file. It does not expand matrices, follow reusable workflows, evaluate conditions or run commands.

Run `npm run check` for TypeScript checks and `npm test` for the parser and layout tests.
