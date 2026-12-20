import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import { basename } from 'node:path';
import type { Request, Snapshot } from './model';
import { readWorkflow } from './workflow';

export function activate(context: vscode.ExtensionContext) {
  const panels = new Map<string, vscode.WebviewPanel>();
  context.subscriptions.push(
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
      function refresh() {
        const state: Snapshot = { type: 'snapshot', filename, version: doc.version };
        try {
          state.workflow = readWorkflow(doc.getText());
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
          if (msg.version !== doc.version) return refresh();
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
        clearTimeout(timer);
        panels.delete(key);
        disposables.forEach((d) => d.dispose());
      });
      context.subscriptions.push(panel);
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
