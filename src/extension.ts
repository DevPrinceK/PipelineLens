import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import { basename } from 'node:path';
import type { Request, Snapshot } from './model';
import { readWorkflow } from './workflow';
import { parseReport, type Report } from './energy';
import { githubHistory, summarise, validRepository, type History } from './history';
import { inspect } from './inspect';
import { propose, showPatch, type Patch } from './edits';

export function activate(context: vscode.ExtensionContext) {
  const panels = new Map<string, vscode.WebviewPanel>();
  const diagnostics = vscode.languages.createDiagnosticCollection('pipelinelens');
  context.subscriptions.push({
    dispose() {
      // Closing panels clears their entries in the shared diagnostic collection.
      for (const panel of panels.values()) panel.dispose();
      diagnostics.dispose();
    },
  });
  context.subscriptions.push(
    vscode.commands.registerCommand('pipelinelens.create', async () => {
      const file = await vscode.workspace.openTextDocument({
        language: 'yaml',
        content: 'on: workflow_dispatch\njobs: {}\n',
      });
      await vscode.window.showTextDocument(file);
      await vscode.commands.executeCommand('pipelinelens.open', file.uri);
    }),
    vscode.commands.registerCommand('pipelinelens.open', async (uri?: vscode.Uri) => {
      const target = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (!target) return vscode.window.showInformationMessage('Open a GitHub Actions YAML file first.');
      const key = target.toString();
      const existing = panels.get(key);
      if (existing) return existing.reveal();
      const doc = await vscode.workspace.openTextDocument(target);
      const filename = basename(target.path);
      const root = vscode.Uri.joinPath(context.extensionUri, 'dist');
      const panel = vscode.window.createWebviewPanel(
        'pipelinelens.graph',
        `PipelineLens: ${filename}`,
        vscode.ViewColumn.Beside,
        { enableScripts: true, localResourceRoots: [root] },
      );
      panels.set(key, panel);
      const web = panel.webview;
      const disposables: vscode.Disposable[] = [];
      let timer: ReturnType<typeof setTimeout> | undefined;
      let report: Report | undefined;
      let history: History | undefined;
      let loading = false;
      let pending: { version: number; token: string; patch: Patch } | undefined;
      const error = (message: string) => web.postMessage({ type: 'error', message });
      function refresh() {
        pending = undefined;
        const state: Snapshot = { type: 'snapshot', filename, version: doc.version };
        diagnostics.delete(doc.uri);
        try {
          state.workflow = readWorkflow(doc.getText());
          const jobs = state.workflow.jobs;
          if (report) {
            const match = jobs.find((job) => job.id === report?.job);
            if (match) {
              match.energy = report;
              state.reportJob = report.job;
            } else report = undefined;
          }
          if (history) {
            const metrics = summarise(jobs, history);
            for (const job of jobs) job.stats = metrics.get(job.id);
            state.history = { repo: history.repo, runs: history.runs, matched: metrics.size };
          }
          state.findings = inspect(state.workflow);
          const levels = {
            error: vscode.DiagnosticSeverity.Error,
            warning: vscode.DiagnosticSeverity.Warning,
            info: vscode.DiagnosticSeverity.Information,
          };
          diagnostics.set(
            doc.uri,
            state.findings.map((finding) => {
              const position = doc.positionAt(jobs.find((job) => job.id === finding.id)!.offset);
              const diagnostic = new vscode.Diagnostic(
                new vscode.Range(position, position.translate(0, finding.id.length)),
                finding.message,
                levels[finding.level],
              );
              diagnostic.source = 'PipelineLens';
              return diagnostic;
            }),
          );
        } catch (e) {
          state.error = (e as Error).message;
        }
        void web.postMessage(state);
      }
      disposables.push(
        vscode.workspace.onDidChangeTextDocument((event) => {
          if (event.document !== doc) return;
          clearTimeout(timer);
          timer = setTimeout(refresh, 160);
        }),
        vscode.workspace.onDidCloseTextDocument((file) => {
          if (file === doc) panel.dispose();
        }),
        web.onDidReceiveMessage(async (msg: Request) => {
          if (msg.type === 'ready') return refresh();
          if (msg.type === 'energy') {
            try {
              if (msg.action === 'script') {
                const uri = vscode.Uri.joinPath(context.extensionUri, 'tools', 'pipelinelens.py');
                const content = new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
                const script = await vscode.workspace.openTextDocument({ language: 'python', content });
                return vscode.window.showTextDocument(script, {
                  viewColumn: vscode.ViewColumn.One,
                  preview: false,
                });
              }
              if (msg.action === 'clear') {
                report = undefined;
                return refresh();
              }
              const choice = await vscode.window.showOpenDialog({
                canSelectMany: false,
                filters: { 'Energy report': ['json'] },
                openLabel: 'Import energy report',
              });
              if (!choice?.length || panels.get(key) !== panel) return;
              if ((await vscode.workspace.fs.stat(choice[0])).size > 65536)
                return error('Energy reports must be under 64 KB.');
              const result = parseReport(
                new TextDecoder().decode(await vscode.workspace.fs.readFile(choice[0])),
              );
              if (!readWorkflow(doc.getText()).jobs.some((job) => job.id === result.job))
                return error('The report job ID is missing from this workflow.');
              report = result;
              return refresh();
            } catch (e) {
              return error((e as Error).message);
            }
          }
          if (msg.type === 'history') {
            if (loading) return;
            if (msg.clear) {
              history = undefined;
              return refresh();
            }
            if (!vscode.workspace.isTrusted)
              return error('Loading GitHub history requires a trusted workspace.');
            loading = true;
            try {
              const repo = await vscode.window.showInputBox({
                title: 'Load public GitHub Actions history',
                prompt: `Send the repository and workflow name (${filename}) to api.github.com. No sign-in or file contents.`,
                placeHolder: 'owner/repository',
                value: history?.repo,
                validateInput: (value) =>
                  validRepository(value) ? undefined : 'Enter a public repository as owner/repository.',
              });
              if (!repo) return;
              history = await vscode.window.withProgress(
                {
                  location: vscode.ProgressLocation.Notification,
                  title: `PipelineLens: loading ${repo} runs`,
                },
                () => githubHistory(repo, filename),
              );
              if (panels.get(key) === panel) refresh();
            } catch (e) {
              if (panels.get(key) === panel) return error((e as Error).message);
            } finally {
              loading = false;
            }
            return;
          }
          if (msg.version !== doc.version) {
            refresh();
            return error('The YAML has changed. Preview the edit again.');
          }
          if (msg.type === 'preview') {
            pending = undefined;
            try {
              const source = doc.getText();
              const patch = propose(source, msg.change);
              const token = randomBytes(16).toString('hex');
              pending = { patch, token, version: doc.version };
              return web.postMessage({
                type: 'preview',
                version: doc.version,
                token,
                ...showPatch(source, patch),
              });
            } catch (e) {
              return error((e as Error).message);
            }
          }
          if (msg.type === 'apply') {
            if (!pending || pending.version !== doc.version || pending.token !== msg.token)
              return error('Preview this change again before applying.');
            const { patch } = pending;
            pending = undefined;
            const edit = new vscode.WorkspaceEdit();
            edit.replace(
              doc.uri,
              new vscode.Range(doc.positionAt(patch.start), doc.positionAt(patch.end)),
              patch.text,
            );
            if (!(await vscode.workspace.applyEdit(edit)))
              return error('Could not apply the edit. Is the file writable?');
            return;
          }
          if (msg.type === 'reveal' && Number.isInteger(msg.offset)) {
            const position = doc.positionAt(msg.offset);
            const editor = vscode.window.visibleTextEditors.find((editor) => editor.document === doc);
            await vscode.window.showTextDocument(doc, {
              viewColumn: editor?.viewColumn ?? vscode.ViewColumn.One,
              selection: new vscode.Range(position, position),
              preserveFocus: true,
            });
          }
        }),
      );
      panel.onDidDispose(() => {
        diagnostics.delete(doc.uri);
        clearTimeout(timer);
        panels.delete(key);
        disposables.forEach((d) => d.dispose());
      });
      const asset = (name: string) => web.asWebviewUri(vscode.Uri.joinPath(root, name));
      const nonce = randomBytes(18).toString('hex');
      web.html = `<!doctype html>
      <html lang="en"><head><meta charset="UTF-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${web.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src ${web.cspSource} data:;">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <link rel="stylesheet" href="${asset('panel.css')}"></head>
      <body><div id="root"></div><script nonce="${nonce}" src="${asset('panel.js')}"></script></body></html>`;
    }),
  );
}
