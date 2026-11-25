import { expect, test, type Page } from "@playwright/test";

/** Cities on the globe are buttons; activate one from the keyboard so the test does not depend on where the camera is. */
async function tapCity(page: Page, name: string) {
  await page.getByRole("button", { name, exact: true }).press("Enter");
}

test("onboarding takes a new student from home base to a drafted map", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/onboarding$/);

  // Step 1: home base. Errors say what to do.
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Pick the city you'll live in.")).toBeVisible();
  await expect(page.getByText("Add your university or program.")).toBeVisible();

  await page.getByLabel("City").selectOption("london");
  await page.getByLabel("University or program").fill("University College London");
  await page.getByLabel("Semester starts").fill("2027-01-11");
  await page.getByLabel("Semester ends").fill("2027-04-23");
  await page.getByLabel("Airports back home (optional)").fill("jfk, ewr");
  await page.getByRole("button", { name: "Next" }).click();

  // Step 2: wishlist, ranked.
  await expect(page.getByRole("heading", { name: "Where do you want to go?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
  for (const city of ["Paris", "Rome", "Dublin"]) await tapCity(page, city);
  const wishlist = page.getByRole("list", { name: /Your wishlist/ }).getByRole("listitem");
  await expect(wishlist).toHaveText([/Paris/, /Rome/, /Dublin/]);
  await page.getByRole("button", { name: "Move Rome up" }).click();
  await expect(wishlist).toHaveText([/Rome/, /Paris/, /Dublin/]);
  await expect(wishlist.first()).toContainText("needs 4 days or more");
  await page.getByRole("button", { name: "Next" }).click();

  // Step 3: free windows. Mark every weekend, then stretch one so Rome fits.
  await expect(page.getByRole("heading", { name: "When are you free?" })).toBeVisible();
  await page.getByRole("button", { name: "Mark every weekend" }).click();
  await expect(page.getByText("14 free")).toBeVisible();
  await page.getByRole("button", { name: /^Saturday, March 13/ }).click();
  await expect(page.getByText("Mar 12–14, 3 days")).toBeVisible();
  await page.getByRole("button", { name: "Ends one day later" }).click();
  await expect(page.getByText("Mar 12–15, 4 days")).toBeVisible();
  await page.getByRole("button", { name: "Draft my semester" }).click();

  // Step 4: the first draft puts Rome in the only 4-day window.
  await expect(page.getByRole("heading", { name: "Your first draft" })).toBeVisible();
  const draft = page.getByRole("list", { name: "Draft plan by window" }).getByRole("listitem");
  await expect(draft.filter({ hasText: "Mar 12–15" })).toContainText("Rome");
  await expect(draft.filter({ hasText: "Jan 15–17" })).toContainText("Paris");
  await page.getByRole("button", { name: "Open my map" }).click();

  // The map shows the plan on the departure board, and it survives a reload.
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: /Rome, \d+ euros.*Idea$/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: /Rome, \d+ euros.*Idea$/ })).toBeVisible();
});

test("the demo semester can be explored and a trip moved along", async ({ page }) => {
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/$/);

  const rows = page.getByRole("button", { name: /euros, high of/ });
  await expect(rows).toHaveCount(7);

  await page.getByRole("button", { name: /Rome, \d+ euros/ }).click();
  await expect(page.getByText(/Rome's €\d+ on March 12\. Plan it\?/)).toBeVisible();
  await page.getByRole("button", { name: "Plan it" }).click();
  await expect(page.getByRole("button", { name: /Rome, \d+ euros.*Planned$/ })).toBeVisible();
  await expect(page.getByText("Rome's planned for March 12. Booked yet?")).toBeVisible();

  // The timeline hops between windows from the keyboard.
  const timeline = page.getByRole("slider", { name: "Semester timeline" });
  await timeline.press("Home");
  await timeline.press("ArrowRight");
  await expect(timeline).toHaveAttribute("aria-valuetext", "Jan 22–24, Edinburgh");
});

test("the schedule suggests long weekends and flags exam clashes", async ({ page }) => {
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await page.getByRole("link", { name: "Schedule" }).click();
  await expect(page.getByRole("heading", { name: "Class schedule" })).toBeVisible();

  // Demo classes run Monday to Thursday, so free Fridays show up as suggestions.
  const windows = page.getByRole("region", { name: "Your free windows" });
  await expect(windows.getByText("7 free")).toBeVisible();
  const suggestions = page.getByRole("region", { name: "Windows you could add" });
  await expect(suggestions.getByText("No Friday class").first()).toBeVisible();
  await suggestions.getByRole("button", { name: "Add", exact: true }).first().click();
  await expect(windows.getByText("8 free")).toBeVisible();

  // An exam inside a window gets flagged.
  const dates = page.getByRole("region", { name: "Exams, excursions and breaks" });
  await dates.getByLabel("Name (optional)").fill("Mock exam");
  await dates.getByLabel("From").fill("2027-03-13");
  await dates.getByRole("button", { name: "Add date" }).click();
  await expect(windows.getByText(/One window clashes/)).toBeVisible();
});
