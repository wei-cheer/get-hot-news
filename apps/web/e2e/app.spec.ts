import { expect, test } from '@playwright/test';

test.describe('HotPulse 热点雷达', () => {
  test('仪表盘展示雷达、KPI 卡片、趋势图与实时连接状态', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.topbar-title')).toHaveText('雷达总览');
    await expect(page.locator('.radar-hero')).toBeVisible();
    await expect(page.locator('.kpi-grid .stat-card')).toHaveCount(5);
    await expect(page.locator('.trend-chart canvas').first()).toBeVisible();
    await expect(page.locator('.live-pill')).toHaveClass(/is-live/);
  });

  test('侧边栏与移动端底部导航可正常切换且无横向溢出', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar .nav-item', { hasText: '关键词监控' }).click();
    await expect(page).toHaveURL(/\/monitors$/);
    await expect(page.locator('.page-title')).toHaveText('关键词监控');
    await page.locator('.sidebar .nav-item', { hasText: '定时任务' }).click();
    await expect(page).toHaveURL(/\/schedules$/);
    await page.locator('.sidebar .nav-item', { hasText: '热点发现' }).click();
    await expect(page).toHaveURL(/\/discover$/);
    await page.locator('.sidebar .nav-item', { hasText: '系统设置' }).click();
    await expect(page.locator('.page-title')).toHaveText('系统设置');

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('.bottom-nav')).toBeVisible();
    await expect(page.locator('.sidebar')).toBeHidden();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await page.locator('.bottom-nav a', { hasText: '监控' }).click();
    await expect(page).toHaveURL(/\/monitors$/);
  });

  test('定时任务可视化选择器：预制与自定义互切并生成正确 cron', async ({ page }) => {
    await page.goto('/schedules');
    await page.getByRole('button', { name: '新建定时任务' }).click();
    const dialog = page.locator('.el-dialog').filter({ hasText: '新建定时任务' });
    await expect(dialog).toBeVisible();

    await dialog.locator('.el-radio-button', { hasText: '自定义时间' }).click();
    const builder = dialog.locator('.cron-builder');
    await expect(builder).toBeVisible();
    await expect(dialog.locator('.cron-preview')).toContainText('每天 09:00');

    // 切换为每周，默认选中周一至周五
    await builder.locator('.el-select').first().click();
    await page.locator('.el-select-dropdown__item:visible').filter({ hasText: '每周' }).click();
    await expect(dialog.locator('.cron-preview')).toContainText('工作日 09:00');
    await expect(builder.locator('.weekday-group .el-checkbox-button.is-checked')).toHaveCount(5);

    // 可回选预制，再切回自定义
    await dialog.locator('.el-radio-button', { hasText: '每天 20:00' }).click();
    await expect(builder).toBeHidden();
    await expect(dialog.locator('.cron-preview')).toContainText('每天 20:00');
    await dialog.locator('.el-radio-button', { hasText: '自定义时间' }).click();
    await expect(builder).toBeVisible();
    await expect(dialog.locator('.cron-preview')).toContainText('工作日 09:00');
  });
});
