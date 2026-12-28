import { expect, test } from '@playwright/test';

test.describe('iOS WebKit touch flows', () => {
  test('Test 1: Resumen Del grupo: expandir Puso/Consumió + abrir detalle y cerrar con X', async ({
    page,
  }) => {
    await page.goto('/demo');

    const delGrupoBtn = page.getByRole('button', { name: 'Del grupo', exact: true });
    await expect(delGrupoBtn).toBeVisible();
    await delGrupoBtn.tap();
    await expect(delGrupoBtn).toHaveAttribute('aria-pressed', 'true');

    const balancesSection = page.locator('section[aria-label="Balances del grupo"]');
    await expect(balancesSection).toBeVisible();

    const firstParticipantRow = balancesSection.locator('button[aria-expanded]').first();
    const firstDetail = balancesSection.getByText(/Puso .* · Consumió /).first();
    await expect(firstParticipantRow).toHaveAttribute('aria-expanded', 'false');
    await expect(firstDetail).not.toBeVisible();
    await firstParticipantRow.tap();
    await expect(firstParticipantRow).toHaveAttribute('aria-expanded', 'true');
    await expect(firstDetail).toBeVisible();
    await expect(balancesSection.getByText(/Puso .* · Consumió /).nth(1)).not.toBeVisible();

    const addButton = page.getByRole('button', { name: 'Agregar gasto' });
    await expect(addButton).toBeVisible();
    await addButton.tap();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const closeBtn = dialog.getByRole('button', { name: 'Cerrar' });
    await closeBtn.tap();

    await expect(dialog).toHaveCount(0);
  });

  test('Test 2: Nuevo gasto: teclado numérico puro + menús desplegables + scroll + cierre con X', async ({
    page,
  }) => {
    await page.goto('/demo');

    const addButton = page.getByRole('button', { name: 'Agregar gasto' });
    await expect(addButton).toBeVisible();
    await addButton.tap();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const amountInput = dialog.getByPlaceholder('0,00');
    await expect(amountInput).toHaveAttribute('inputmode', 'decimal');
    await expect(dialog.getByRole('button', { name: 'Usar calculadora' })).toHaveCount(0);

    await amountInput.fill('abc1250.50');
    await expect(amountInput).toHaveValue('1250.50');

    const descInput = dialog.getByPlaceholder('¿Qué pagaste?');
    await descInput.fill('Cena iOS WebKit');

    const pagoBtn = dialog.getByRole('button', { name: /Pagó/ });
    await pagoBtn.tap();
    await expect(pagoBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(dialog.getByText('¿Quién pagó?')).toBeVisible();

    const participanBtn = dialog.getByRole('button', { name: /Participan/ });
    await participanBtn.tap();
    await expect(participanBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(dialog.getByRole('button', { name: 'Todos', exact: true })).toBeVisible();

    const masOpcionesBtn = dialog.getByRole('button', { name: /Más opciones/ });
    await masOpcionesBtn.tap();
    await expect(masOpcionesBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(dialog.getByPlaceholder('Ej. Incluye propina o algún detalle útil')).toBeVisible();

    const scrollMetrics = await dialog.locator('.overflow-y-auto').evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      return {
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        scrollTop: el.scrollTop,
      };
    });
    expect(scrollMetrics.scrollHeight).toBeGreaterThanOrEqual(scrollMetrics.clientHeight);
    expect(scrollMetrics.scrollTop).toBeGreaterThan(0);

    const closeBtn = dialog.getByRole('button', { name: 'Cerrar' });
    await closeBtn.tap();

    await expect(dialog).toHaveCount(0);
  });

  test('Test 3: Tema oscuro sin refrescar en iOS', async ({ page }) => {
    await page.goto('/');

    await page.evaluate(() => {
      (window as unknown as { __noReloadMarker?: boolean }).__noReloadMarker = true;
    });

    const toggleToDark = page.getByRole('button', { name: 'Cambiar a modo oscuro' });
    await expect(toggleToDark).toBeVisible();
    await toggleToDark.tap();

    const darkState = await page.evaluate(() => {
      const metas = Array.from(document.querySelectorAll('meta[name="theme-color"]'));
      return {
        metaCount: metas.length,
        hasMediaAttr: metas.some((m) => m.hasAttribute('media')),
        metaContent: metas[0]?.getAttribute('content') ?? null,
        colorScheme: document.documentElement.style.colorScheme,
        backgroundColor: document.documentElement.style.backgroundColor,
        noReload: (window as unknown as { __noReloadMarker?: boolean }).__noReloadMarker === true,
      };
    });

    expect(darkState.noReload).toBe(true);
    expect(darkState.metaCount).toBe(1);
    expect(darkState.hasMediaAttr).toBe(false);
    expect(darkState.metaContent).toBe('#111113');
    expect(darkState.colorScheme).toBe('dark');
    expect(darkState.backgroundColor).toBe('rgb(17, 17, 19)');

    const toggleToLight = page.getByRole('button', { name: 'Cambiar a modo claro' });
    await expect(toggleToLight).toBeVisible();
    await toggleToLight.tap();

    const lightState = await page.evaluate(() => {
      const metas = Array.from(document.querySelectorAll('meta[name="theme-color"]'));
      return {
        metaCount: metas.length,
        hasMediaAttr: metas.some((m) => m.hasAttribute('media')),
        metaContent: metas[0]?.getAttribute('content') ?? null,
        colorScheme: document.documentElement.style.colorScheme,
        backgroundColor: document.documentElement.style.backgroundColor,
        noReload: (window as unknown as { __noReloadMarker?: boolean }).__noReloadMarker === true,
      };
    });

    expect(lightState.noReload).toBe(true);
    expect(lightState.metaCount).toBe(1);
    expect(lightState.hasMediaAttr).toBe(false);
    expect(lightState.metaContent).toBe('#F7F6F2');
    expect(lightState.colorScheme).toBe('light');
    expect(lightState.backgroundColor).toBe('rgb(247, 246, 242)');
  });

  test('Test 4: Ajustes: acordeón Opciones avanzadas', async ({ page }) => {
    await page.goto('/demo');

    const settingsBtn = page.getByRole('button', { name: /^Ajustes del grupo y perfil/ });
    await expect(settingsBtn).toBeVisible();
    await settingsBtn.tap();

    const esteGrupoTab = page.getByRole('tab', { name: 'Este grupo' });
    await expect(esteGrupoTab).toBeVisible();
    await esteGrupoTab.tap();
    await expect(esteGrupoTab).toHaveAttribute('aria-selected', 'true');

    const advancedBtn = page.getByRole('button', { name: /Opciones avanzadas/ });
    await expect(advancedBtn).toBeVisible();
    await expect(advancedBtn).toHaveAttribute('aria-expanded', 'false');

    await advancedBtn.tap();
    await expect(advancedBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText('Medios de pago del grupo')).toBeVisible();
  });
});
