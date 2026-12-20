const assert = require('node:assert/strict');
const vscode = require('vscode');

exports.run = async function () {
  const file = await vscode.workspace.openTextDocument({
    language: 'yaml',
    content: 'jobs:\n  verify:\n    needs: missing\n    runs-on: ubuntu-latest\n',
  });
  const editor = await vscode.window.showTextDocument(file);
  await vscode.commands.executeCommand('pipelinelens.open', file.uri);

  // Diagnostics appear only after the real webview loads and sends its ready message.
  const issues = () =>
    vscode.languages.getDiagnostics(file.uri).filter((d) => d.source === 'PipelineLens');
  async function until(predicate) {
    for (let i = 0; i < 300; i++) {
      if (predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.fail('Timed out waiting for diagnostics: ' + JSON.stringify(issues()));
  }
  await until(() => issues().some((d) => d.message.includes('Unknown dependency')));
  await editor.edit((builder) => builder.delete(file.lineAt(2).rangeIncludingLineBreak));
  await until(() => issues().length === 0);
  console.log('PipelineLens extension host: live diagnostics passed');
};
