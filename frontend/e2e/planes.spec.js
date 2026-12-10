import { test, expect } from '@playwright/test';

test.describe('Pruebas E2E de Interfaz - Gestión de Planes', () => {
  // Prueba A (Alta y borrado):
  // Navegar a '/', llenar el formulario de creación con un título único (Date.now()),
  // hacer clic en el botón de agregar, verificar que el texto del plan aparece visible en la lista,
  // hacer clic en el botón de borrar ese plan específico, y verificar que desaparece.
  test('Prueba A (Alta y borrado): Crear un plan, verificar su aparición en la lista y borrarlo', async ({ page }) => {
    await page.goto('/');

    // 1. Abrir vista de creación de plan desde la navegación
    const btnCrearNav = page.getByRole('button', { name: /\+ Crear Plan/i });
    await expect(btnCrearNav).toBeVisible();
    await btnCrearNav.click();

    // 2. Completar formulario con título único
    const tituloUnico = `Plan E2E ${Date.now()}`;
    await page.locator('#nombre').fill(tituloUnico);
    await page.locator('#fechaInicio').fill('2026-11-15T10:00');
    await page.locator('#fechaFin').fill('2026-11-15T18:00');
    await page.locator('#ubicacion').fill('Parque Sarmiento, Córdoba');
    await page.locator('#capacidad').fill('25');
    await page.locator('#descripcion').fill('Plan de prueba E2E automatizado con Playwright');

    // Elegir la primera opción del desplegable de categorías
    await page.locator('select').first().selectOption({ index: 1 });

    // 3. Hacer clic en el botón de agregar / publicar y capturar el ID creado para limpieza segura
    const btnPublicar = page.getByRole('button', { name: /Publicar Plan|Agregar/i });
    await expect(btnPublicar).toBeEnabled();
    const createResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/planes') && res.request().method() === 'POST'
    );
    await btnPublicar.click();
    const createRes = await createResponsePromise;
    expect(createRes.status()).toBe(201);
    const createdPlan = await createRes.json();
    const createdId = createdPlan.id || createdPlan.ID;

    let deletedViaUI = false;
    try {
      // 4. Verificar que el texto del plan aparece visible en la lista (feed de novedades)
      await expect(page.getByText(tituloUnico).first()).toBeVisible({ timeout: 10000 });

      // 5. Hacer clic en el botón de borrar de ese plan específico y esperar respuesta DELETE 200
      const planCard = page.locator('.plan-card').filter({ hasText: tituloUnico });
      const btnBorrar = planCard.getByRole('button', { name: /Borrar|Eliminar/i });
      await expect(btnBorrar).toBeVisible();

      const deleteResponsePromise = page.waitForResponse(
        (res) => res.url().includes(`/api/planes/${createdId}`) && res.request().method() === 'DELETE'
      );
      await btnBorrar.click();
      const deleteRes = await deleteResponsePromise;
      expect(deleteRes.status()).toBe(200);
      deletedViaUI = true;

      // 6. Verificar que desaparece de la vista y se mantiene eliminado tras recargar la página
      await expect(page.locator('.plan-card').filter({ hasText: tituloUnico })).toHaveCount(0);
      await page.reload();
      await expect(page.locator('.status-message.loading')).not.toBeVisible();
      await expect(page.locator('.plan-card').filter({ hasText: tituloUnico })).toHaveCount(0);
    } finally {
      if (!deletedViaUI && createdId) {
        await page.request.delete(`/api/planes/${createdId}`).catch(() => {});
      }
    }
  });

  // Prueba B (Validación):
  // Navegar a '/', intentar crear un plan inválido, hacer clic en agregar,
  // y verificar que aparece un mensaje de error visual (usando getByRole 'alert' o similar) y que no se agregó a la lista.
  test('Prueba B (Validación): Formulario inválido muestra mensaje de error y no agrega el plan', async ({ page }) => {
    await page.goto('/');

    // 1. Ir a la vista del formulario
    const btnCrearNav = page.getByRole('button', { name: /\+ Crear Plan/i });
    await expect(btnCrearNav).toBeVisible();
    await btnCrearNav.click();

    // 2. Completar campos con fechas inválidas (fin anterior a inicio) para disparar validación de negocio
    const tituloInvalido = `Plan Inválido ${Date.now()}`;
    await page.locator('#nombre').fill(tituloInvalido);
    await page.locator('#fechaInicio').fill('2026-11-20T18:00');
    await page.locator('#fechaFin').fill('2026-11-20T10:00'); // Fin antes de inicio
    await page.locator('#ubicacion').fill('Auditorio Central');
    await page.locator('#capacidad').fill('15');

    // 3. Hacer clic en agregar
    const btnPublicar = page.getByRole('button', { name: /Publicar Plan|Agregar/i });
    await btnPublicar.click();

    // 4. Verificar mensaje de error visual accesible mediante getByRole 'alert'
    const errorAlert = page.getByRole('alert').or(page.locator('.alert-box.alert-error'));
    await expect(errorAlert).toBeVisible();
    await expect(errorAlert).toContainText(/posterior|error|obligatorio|inválido|seleccionar/i);

    // 5. Volver al feed de Novedades y verificar que el plan inválido NO fue agregado
    const btnNovedades = page.getByRole('button', { name: /Novedades/i });
    await btnNovedades.click();

    const planNoCreado = page.locator('.plan-card').filter({ hasText: tituloInvalido });
    await expect(planNoCreado).toHaveCount(0);
  });

  // Prueba C (Persistencia visual tras recargar):
  // Crear un plan mediante la interfaz, verificar que aparece en la lista,
  // recargar la página con `page.reload()`, confirmar que persiste visible con la cantidad actualizada
  // y luego eliminarlo para dejar el entorno limpio.
  test('Prueba C (Persistencia visual): El plan creado persiste visible en el listado al recargar la página', async ({ page }) => {
    await page.goto('/');

    // 1. Esperar que termine la carga inicial y registrar la cantidad base de planes
    await expect(page.locator('.status-message.loading')).not.toBeVisible();
    const planesLocator = page.locator('.plan-card');
    const cantidadInicial = await planesLocator.count();

    // 2. Navegar a crear plan y completar el formulario como usuario real
    const btnCrearNav = page.getByRole('button', { name: /\+ Crear Plan/i });
    await expect(btnCrearNav).toBeVisible();
    await btnCrearNav.click();

    const tituloPersistencia = `Plan Persistencia ${Date.now()}`;
    await page.locator('#nombre').fill(tituloPersistencia);
    await page.locator('#fechaInicio').fill('2026-11-18T10:00');
    await page.locator('#fechaFin').fill('2026-11-18T14:00');
    await page.locator('#ubicacion').fill('Cerro de las Rosas, Córdoba');
    await page.locator('#capacidad').fill('12');
    await page.locator('#descripcion').fill('Verificación de persistencia real tras recarga');
    await page.locator('select').first().selectOption({ index: 1 });

    const btnPublicar = page.getByRole('button', { name: /Publicar Plan|Agregar/i });
    await expect(btnPublicar).toBeEnabled();
    const createResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/planes') && res.request().method() === 'POST'
    );
    await btnPublicar.click();
    const createRes = await createResponsePromise;
    expect(createRes.status()).toBe(201);
    const createdPlan = await createRes.json();
    const createdId = createdPlan.id || createdPlan.ID;

    let deletedViaUI = false;
    try {
      // 3. Verificar aparición en el listado y aumento de la cantidad
      await expect(page.getByText(tituloPersistencia).first()).toBeVisible({ timeout: 10000 });
      await expect(planesLocator).toHaveCount(cantidadInicial + 1);

      // 4. Recargar la página y verificar que el plan sigue persistiendo desde la BD
      await page.reload();
      await expect(page.locator('.status-message.loading')).not.toBeVisible();
      await expect(page.getByText(tituloPersistencia).first()).toBeVisible({ timeout: 10000 });
      await expect(planesLocator).toHaveCount(cantidadInicial + 1);

      // 5. Eliminar el plan creado desde la UI para dejar el entorno limpio
      const planCard = page.locator('.plan-card').filter({ hasText: tituloPersistencia });
      const btnBorrar = planCard.getByRole('button', { name: /Borrar|Eliminar/i });
      await expect(btnBorrar).toBeVisible();
      const deleteResponsePromise = page.waitForResponse(
        (res) => res.url().includes(`/api/planes/${createdId}`) && res.request().method() === 'DELETE'
      );
      await btnBorrar.click();
      const deleteRes = await deleteResponsePromise;
      expect(deleteRes.status()).toBe(200);
      deletedViaUI = true;
      await expect(planesLocator).toHaveCount(cantidadInicial);
    } finally {
      if (!deletedViaUI && createdId) {
        await page.request.delete(`/api/planes/${createdId}`).catch(() => {});
      }
    }
  });
});
