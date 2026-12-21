import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("open the checks with a keyboard", async ({ page }) => {
  await page.goto("/");
  const summary = page.getByText("Project checks");
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "Back to start" }),
  ).toBeVisible();
});

test("@a11y home has no detected violations", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Project checks").click();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
