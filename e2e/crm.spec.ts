import { expect, test, type Page } from "@playwright/test";

async function login(page: Page, who: "OWNER" | "MANAGER") {
  await page.goto("/login");
  await page.getByLabel("Пошта").fill(process.env[`DEMO_${who}_EMAIL`]!);
  await page.getByLabel("Пароль").fill(process.env[`DEMO_${who}_PASSWORD`]!);
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page.getByRole("heading", { name: "Хто не оплатив" })).toBeVisible();
}

const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), page.url()).toBeLessThanOrEqual(0);

const shot = (page: Page, name: string) => page.screenshot({ path: `shots/${name}.png`, fullPage: true });

test("без входу відкривається лише сторінка входу", async ({ page }) => {
  await page.goto("/clients");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Пошта").fill("nobody@example.com");
  await page.getByLabel("Пароль").fill("wrong-password");
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page.getByText("Невірна пошта або пароль")).toBeVisible();
  await expect(page.getByLabel("Пошта")).toHaveValue("nobody@example.com");
  await shot(page, "login");
});

test("власник: усі боржники, порядок і фільтр за менеджером", async ({ page }) => {
  await login(page, "OWNER");
  const debtors = page.getByTestId("debtor");
  await expect(debtors).toHaveCount(7);
  await expect(debtors.first()).toContainText("Меблі «Дубок»");
  await expect(debtors.first()).toContainText("61 день прострочки");
  await expect(debtors.last()).toContainText("строк не настав");
  await noSideScroll(page);
  await shot(page, "debtors-owner");

  await page.getByRole("link", { name: "Андрій Коваль" }).click();
  await expect(debtors).toHaveCount(3);
  await expect(page.getByText("Меблі «Дубок»")).toHaveCount(0);
  await expect(page.getByTestId("total")).toHaveText(/60.200 ₴/);
});

test("менеджер: лише свої, часткові оплати з екрана боржників", async ({ page, browser }) => {
  await login(page, "MANAGER");
  await expect(page.getByTestId("debtor")).toHaveCount(3);
  await expect(page.getByLabel("Фільтр за менеджером")).toHaveCount(0);

  const card = page.getByTestId("debtor").filter({ hasText: "Усмішка" });
  await card.getByRole("button", { name: "Оплата" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Сума").fill("99999");
  await dialog.getByRole("button", { name: "Зберегти оплату" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Сума більша за залишок");
  await expect(dialog.getByLabel("Сума")).toHaveValue("99999");
  await shot(page, "payment-error");
  await dialog.getByLabel("Сума").fill("8 500,50");
  await dialog.getByRole("button", { name: "Зберегти оплату" }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText(/29.999,50 ₴/);

  await card.getByRole("link", { name: /Онлайн-запис/ }).click();
  await expect(page.getByTestId("status")).toHaveText("Частково оплачено");
  await expect(page.getByRole("button", { name: "Оформити повернення" })).toHaveCount(0);
  await noSideScroll(page);
  await shot(page, "invoice-manager");
  await page.getByRole("button", { name: "Внести оплату" }).click();
  await dialog.getByLabel("Сума").fill("29999,50");
  await dialog.getByRole("button", { name: "Зберегти оплату" }).click();
  await expect(page.getByTestId("status")).toHaveText("Оплачено");
  await expect(page.getByTestId("balance")).toHaveText(/^0 ₴$/);

  // Пряме посилання на чужого клієнта не відкривається.
  const other = await browser.newPage({ baseURL: "http://localhost:3105" });
  await login(other, "OWNER");
  await other.goto("/clients");
  const href = await other.getByRole("link", { name: /Дубок/ }).getAttribute("href");
  await other.close();
  await page.goto(href!);
  await expect(page.getByText("Сторінку не знайдено")).toBeVisible();
});

test("менеджер: новий клієнт, рахунок, статус, скасування оплати", async ({ page }) => {
  await login(page, "MANAGER");
  await page.getByRole("link", { name: "Клієнти", exact: true }).click();
  await page.getByRole("button", { name: "Додати клієнта" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Назва або ім'я").fill("Пекарня «Тест»");
  await expect(dialog.getByLabel("Менеджер")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Зберегти" }).click();
  await expect(dialog).toBeHidden();
  await noSideScroll(page);
  await shot(page, "clients");
  await page.getByRole("link", { name: /Пекарня/ }).click();
  await page.getByRole("button", { name: "Виставити рахунок" }).click();
  await dialog.getByLabel("За що").fill("Перевірка");
  await dialog.getByLabel("Сума").fill("1000");
  await dialog.getByLabel("Оплатити до").fill("2020-01-01");
  await dialog.getByRole("button", { name: "Зберегти" }).click();
  await page.getByRole("link", { name: /Перевірка/ }).click();
  await expect(page.getByTestId("status")).toHaveText("Виставлено");
  await page.getByRole("button", { name: "Позначити «Очікуємо»" }).click();
  await expect(page.getByTestId("status")).toHaveText("Очікуємо");
  await page.getByRole("button", { name: "Внести оплату" }).click();
  await dialog.getByLabel("Сума").fill("400");
  await dialog.getByRole("button", { name: "Зберегти оплату" }).click();
  await expect(page.getByTestId("balance")).toHaveText(/600 ₴/);
  await page.getByTestId("payment").getByRole("button", { name: "Скасувати" }).click();
  await dialog.getByRole("button", { name: "Скасувати оплату" }).click();
  await expect(page.getByTestId("balance")).toHaveText(/1.000 ₴/);
  await expect(page.getByTestId("payment")).toContainText("скасовано");
});

test("власник: повернення закриває рахунок", async ({ page }) => {
  await login(page, "OWNER");
  await page.getByRole("link", { name: "Рахунки", exact: true }).click();
  await noSideScroll(page);
  await shot(page, "invoices");
  await page.getByRole("link", { name: "Частково оплачено", exact: true }).click();
  await expect(page).toHaveURL(/status=partial/);
  await expect(page.getByRole("link", { name: /Швидко/ })).toHaveCount(1);
  await page.getByRole("link", { name: /Швидко/ }).click();
  await page.getByRole("button", { name: "Оформити повернення" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Причина").fill("Клієнт відмовився");
  await shot(page, "refund");
  await dialog.getByRole("button", { name: "Оформити повернення" }).click();
  await expect(page.getByTestId("status")).toHaveText("Повернення");
  await expect(page.getByRole("button", { name: "Внести оплату" })).toHaveCount(0);
  await page.getByRole("link", { name: "Хто не оплатив" }).click();
  await expect(page.getByTestId("debtor").first()).toBeVisible();
  await expect(page.getByText("Доставка «Швидко»")).toHaveCount(0);
});

test("комп'ютер: екран боржників", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await login(page, "OWNER");
  await noSideScroll(page);
  await shot(page, "desktop");
});
