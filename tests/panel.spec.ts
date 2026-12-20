import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { readWorkflow } from '../src/workflow';
import { apply, propose, showPatch, type Patch } from '../src/edits';
import type { Request, Reply } from '../src/model';

test.use({
  viewport: { width: 1060, height: 850 },
  launchOptions: { executablePath: process.env.TEST_BROWSER_PATH },
});
test('inspect a job, check the YAML preview, cancel, and apply a link', async ({ page }) => {
  let source = readFileSync('examples/release.yml', 'utf8');
  let pending: Patch | undefined;
  let version = 1;
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setContent('<html><body><div id="root"></div></body></html>');
  const post = async (msg: Reply) => page.evaluate((data) => window.postMessage(data, '*'), msg);
  await page.exposeFunction('dispatch', async (msg: Request) => {
    if (msg.type === 'preview') {
      pending = propose(source, msg.change);
      return post({ type: 'preview', token: 'test', version, ...showPatch(source, pending) });
    }
    if (msg.type === 'apply') {
      source = apply(source, pending!);
      version++;
    }
    await post({ type: 'snapshot', filename: 'release.yml', version, workflow: readWorkflow(source) });
  });
  await page.evaluate(() => {
    Object.assign(window, {
      acquireVsCodeApi: () => ({ postMessage: Reflect.get(window, 'dispatch') }),
    });
  });
  await page.addStyleTag({ path: 'dist/panel.css' });
  await page.addScriptTag({ path: 'dist/panel.js' });
  await expect(page.locator('.tile')).toHaveCount(4);
  const deploy = page.locator('.tile').filter({ hasText: 'Package VSIX' });
  await expect(deploy).toBeInViewport({ ratio: 0.95 });
  await page.locator('.tile').filter({ hasText: 'Unit tests' }).click();
  await expect(page.locator('aside .step')).toHaveCount(3);
  await expect.poll(async () => (await deploy.boundingBox())!.x).toBeLessThan(350);
  await page.screenshot({ path: 'dist/workflow.png' });
  await page.getByText('Add energy check').click();
  await page.getByText('Preview check').click();
  await expect(page.locator('dialog .after')).toContainText('--job test --limit 10');
  await page.getByText('Cancel', { exact: true }).click();
  await page.getByText('Add energy check').click();
  const add = page.getByLabel('Add dependency');
  await add.selectOption('check');
  await expect(page.locator('dialog .after')).toContainText('needs: ["build","check"]');
  await page.getByText('Cancel', { exact: true }).click();
  expect(version).toEqual(1);
  await add.selectOption('check');
  await page.getByText('Apply edit').click();
  await expect(page.getByTitle('Remove check')).toBeVisible();
  expect(source).toContain('needs: ["build","check"]');
  expect(errors).toEqual([]);
});
