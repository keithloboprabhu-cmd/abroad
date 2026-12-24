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

  // Only the city and the dates are asked for.
  await page.locator("#home-form select").selectOption("london");
  await page.getByLabel("Semester starts").fill("2027-01-11");
  await page.getByLabel("Semester ends").fill("2027-04-23");
  await page.getByRole("button", { name: "Next" }).click();

  // Step 2: wishlist, ranked.
  await expect(page.getByRole("heading", { name: "Where do you want to go?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
  await expect(page.getByText("Add a city to go on.")).toBeVisible();
  for (const city of ["Paris", "Rome", "Dublin"]) await tapCity(page, city);
  const wishlist = page.locator(".wl-rows > li");
  await expect(wishlist).toHaveText([/Paris/, /Rome/, /Dublin/]);
  await page.getByRole("button", { name: /^Move Rome/ }).press("ArrowUp");
  await expect(wishlist).toHaveText([/Rome/, /Paris/, /Dublin/]);
  await expect(wishlist.first()).not.toContainText("days or more");
  // Search by a local name and add it, then make it a Must: it goes ahead of every Want.
  await page.getByLabel("Find a city").fill("Praha");
  await page.getByRole("button", { name: "Add Prague" }).click();
  await expect(wishlist).toHaveText([/Rome/, /Paris/, /Dublin/, /Prague/]);
  await page.getByRole("group", { name: "How much you want to go to Prague" }).getByRole("button", { name: "Must" }).click();
  await expect(wishlist).toHaveText([/Prague/, /Rome/, /Paris/, /Dublin/]);
  await page.getByRole("group", { name: "How much you want to go to Prague" }).getByRole("button", { name: "Maybe" }).click();
  await expect(wishlist).toHaveText([/Rome/, /Paris/, /Dublin/, /Prague/]);
  await page.getByRole("button", { name: "Remove Prague" }).click();
  await expect(wishlist).toHaveText([/Rome/, /Paris/, /Dublin/]);
  // Drag a city anywhere: Dublin from Want into the empty Must group, then back with its tier buttons.
  // Must is scrolled out of view, so hold it at the top of the panel until the list scrolls up to it.
  const dublin = (await page.locator('[data-wish="dublin"] .row-main').boundingBox())!;
  const panel = (await page.locator(".sheet-body").boundingBox())!;
  await page.mouse.move(dublin.x + 20, dublin.y + 10);
  await page.mouse.down();
  await page.mouse.move(dublin.x + 30, panel.y + 12, { steps: 6 });
  await expect(page.locator('[data-drop-tier="must"]')).toBeInViewport();
  const must = (await page.locator('[data-drop-tier="must"]').boundingBox())!;
  await page.mouse.move(must.x + must.width / 2, must.y + must.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('[data-drop-tier="must"] [data-wish]')).toHaveText([/Dublin/]);
  await expect(wishlist).toHaveText([/Dublin/, /Rome/, /Paris/]);
  await page.getByRole("group", { name: "How much you want to go to Dublin" }).getByRole("button", { name: "Want" }).click();
  await expect(wishlist).toHaveText([/Rome/, /Paris/, /Dublin/]);
  // Bruges and Ghent are close enough to share a weekend.
  for (const name of ["Bruges", "Ghent"]) {
    await page.getByLabel("Find a city").fill(name);
    await page.getByRole("button", { name: `Add ${name}` }).click();
  }
  await page.getByRole("button", { name: "Next" }).click();

  // Step 3: classes, exams and breaks, one list at a time. Optional, so it can be skipped.
  await expect(page.getByRole("heading", { name: "Classes, exams and breaks" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Classes" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Exams" }).click();
  await expect(page.getByText(/^No exams yet/)).toBeVisible();
  await page.getByRole("tab", { name: "Breaks" }).click();
  await expect(page.getByText(/^No breaks yet/)).toBeVisible();
  await page.getByRole("button", { name: "Skip for now" }).click();

  // Step 4: every weekend starts out free. A longer weekend preset reshapes them all; then stretch one by hand.
  await expect(page.getByRole("button", { name: "Mark every weekend" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "When are you free?" })).toBeVisible();
  await expect(page.getByText("14 free")).toBeVisible();
  await page.getByRole("radio", { name: "Fri to Mon" }).click();
  await page.getByRole("button", { name: /^Saturday, January 16/ }).click();
  await expect(page.getByText("Jan 15–18, 4 days")).toBeVisible();
  await page.getByRole("radio", { name: "Fri to Sun" }).click();
  await expect(page.getByText("Jan 15–17, 3 days")).toBeVisible();
  await page.getByRole("button", { name: /^Saturday, March 13/ }).click();
  await expect(page.getByText("Mar 12–14, 3 days")).toBeVisible();
  await page.getByRole("button", { name: "Ends one day later" }).click();
  await expect(page.getByText("Mar 12–15, 4 days")).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();

  // Step 5: friends. One has a public account and brings their calendar; one is typed in and stays put.
  await expect(page.getByRole("heading", { name: "Who else is abroad?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Skip for now" })).toBeVisible();
  await page.getByLabel("Find a friend on Abroad!").fill("@jonahk");
  await page.getByRole("button", { name: "Add Jonah Kim" }).click();
  const added = page.getByRole("list", { name: "Friends you added" });
  await expect(added).toContainText("trips come from their calendar");
  await expect(added).toContainText("Prague");
  await page.getByRole("button", { name: "Not on Abroad!? Add them yourself" }).click();
  await page.getByLabel("Friend’s name").fill("Sam");
  await page.getByLabel("Studying in").selectOption("rome");
  await page.getByRole("button", { name: "Add friend" }).click();
  await expect(added).toContainText("Assumed in Rome every weekend");
  await page.getByRole("button", { name: "Next" }).click();

  // Step 6: a rough budget, what matters more, and how you travel.
  await expect(page.getByRole("heading", { name: "Budget and travel style" })).toBeVisible();
  await page.getByLabel("Trip budget for the semester").fill("3000");
  await page.getByRole("radio", { name: "Better weather" }).click();
  await expect(page.getByRole("radio", { name: "Better weather" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("radio", { name: "Private room or flat" }).click();
  await expect(page.getByText("Trip costs use a private room's typical price.")).toBeVisible();
  await page.getByRole("radio", { name: "Checked bag" }).click();
  await page.getByRole("button", { name: "One more person" }).click();
  await expect(page.getByText("2 people")).toBeVisible();
  await page.getByRole("button", { name: "Draft my semester" }).click();

  // Step 7: every city gets a weekend, and nearby Bruges and Ghent share one.
  await expect(page.getByRole("heading", { name: "Your first draft" })).toBeVisible();
  const draft = page.getByRole("list", { name: "Draft plan by weekend" }).getByRole("listitem");
  await expect(draft.filter({ hasText: "Bruges + Ghent" })).toHaveCount(1);
  await expect(draft.filter({ hasText: "Rome" })).toHaveCount(1);
  await expect(draft.filter({ hasText: "Paris" })).toHaveCount(1);
  await expect(draft.filter({ hasText: "Dublin" })).toHaveCount(1);
  // The draft hands you straight to the soonest trip, ready to book.
  await expect(page.getByText(/^First up: /)).toBeVisible();
  await page.getByRole("button", { name: /^Plan my trip to / }).click();
  await expect(page).toHaveURL(/\/trip\?w=.+&step=flight$/);
  await expect(page.getByRole("navigation", { name: "Plan this trip" })).toBeVisible();

  // The map shows the plan on the departure board, and it survives a reload.
  await page.getByRole("navigation", { name: "Screens" }).getByRole("link", { name: "Map" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: /Rome, \d+ euros.*Idea$/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: /Rome, \d+ euros.*Idea$/ })).toBeVisible();
});

test("the demo board can be explored, locked and re-planned", async ({ page }) => {
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/$/);

  // Seven windows, each with a trip.
  await expect(page.getByRole("button", { name: /euros(, a good deal)?, high of/ })).toHaveCount(7);

  // Drag a trip onto another weekend and the two swap. The drop does not also select the row.
  const from = (await page.getByRole("button", { name: /^March 12 to 15, Rome/ }).boundingBox())!;
  const to = (await page.getByRole("button", { name: /^April 9 to 12, Barcelona/ }).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 12, { steps: 3 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole("button", { name: /^March 12 to 15, Barcelona/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^April 9 to 12, Rome/ })).toBeVisible();
  // A trip with a saved flight or bed cannot be dragged: its bookings are for its dates.
  await expect(page.locator('.dep-row[data-status="booked"][data-draggable]')).toHaveCount(0);

  // Selecting a row explains the pick and offers the trip.
  const paris = page.getByRole("button", { name: /Paris, \d+ euros/ });
  await paris.click();
  await expect(page.getByText(/^Paris, Apr 16–18, €\d+(, a good deal)?$/)).toBeVisible();
  // The card for the last pick may still be fading out, so look at the newest one.
  await expect(page.getByRole("link", { name: "Open trip" }).last()).toHaveAttribute("href", /w=w7$/);

  // A locked idea stays put when the semester is re-planned.
  await page.getByRole("button", { name: "Lock this pick" }).click();
  await expect(page.getByRole("button", { name: /Paris, \d+ euros.*Idea, locked$/ })).toBeVisible();
  await page.getByRole("button", { name: "Re-plan" }).click();
  await expect(page.getByRole("button", { name: /^April 16 to 18, Paris, .*locked$/ })).toBeVisible();
  // Booked and planned trips never move either.
  await expect(page.getByRole("button", { name: /^February 5 to 7, Dublin, .*Booked/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^February 19 to 22, Amsterdam, .*Planned/ })).toBeVisible();

  // Removing an idea leaves the window open.
  await page.getByRole("button", { name: /^April 9 to 12, / }).click();
  // Earlier cards fade out first; wait for the one left.
  const remove = page.getByRole("button", { name: /^Remove .* from this weekend$/ });
  await expect(remove).toHaveCount(1);
  await remove.click();
  await expect(page.getByRole("button", { name: "April 9 to 12, free" })).toBeVisible();

  // The timeline hops between windows from the keyboard.
  const timeline = page.getByRole("slider", { name: "Semester timeline" });
  await timeline.press("Home");
  await timeline.press("ArrowRight");
  // Leo studies in Edinburgh, so the timeline says so.
  await expect(timeline).toHaveAttribute("aria-valuetext", "Jan 22–24, Edinburgh. Leo is here too");
});

test("one trip can be planned end to end", async ({ page }) => {
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await page.getByRole("button", { name: /^March 12 to 15, / }).click();
  await page.getByRole("link", { name: "Open trip" }).click();
  await expect(page).toHaveURL(/\/trip\?w=w4$/);

  // Change the destination to Rome from the list (it may already be Rome).
  await page.getByRole("button", { name: "Change city" }).click();
  await page.locator(".picker-list").getByRole("button", { name: /^Rome/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Let's plan your trip to Rome");
  await expect(page.getByText(/^Mar 12–15, 4 days\.$/)).toBeVisible();

  // Planning goes one step at a time: a flight, a bed, what to see, the itinerary, then tips.
  const steps = page.getByRole("navigation", { name: "Plan this trip" });
  await expect(steps.getByRole("button")).toHaveCount(5);
  await expect(steps.getByRole("button", { name: /^Flight/ })).toHaveAttribute("aria-current", "step");
  await expect(page.getByRole("region", { name: "Where to stay" })).toHaveCount(0);

  // Flights: the weekend's fare from the flight API, set against the usual Friday fare, booked on Aviasales; other days and other sites below.
  const flights = page.getByRole("region", { name: "Flights" });
  const best = flights.getByLabel("Best fare for your weekend");
  await expect(best).toContainText("LON → ROM");
  await expect(best).toContainText(/€\d+round trip/);
  await expect(best).toContainText(/usual €\d+ for a Friday/);
  await expect(best.getByRole("link", { name: /Book on Aviasales/ })).toHaveAttribute("href", /LON1203ROM1503/);
  await expect(best).toContainText("Seen on Aviasales Nov 22");
  // Other days and other sites wait behind one line that names the lowest fare.
  await flights.getByText("Other days and sites").click();
  await expect(flights.getByRole("list", { name: "Cheapest fare by departure day" }).getByRole("listitem")).toHaveCount(7);
  await expect(flights.getByRole("link", { name: /Google Flights/ })).toHaveAttribute("href", /London.*Rome.*2027-03-12.*2027-03-15/);

  // Record the flight once it is booked; its times shape the first and last day.
  await flights.getByRole("button", { name: "Add your flight" }).click();
  const flightForm = page.getByRole("dialog", { name: "Your flight" });
  const out = flightForm.getByRole("group", { name: "Flight out" });
  await out.getByLabel("Departs").fill("07:10");
  await out.getByLabel("Lands").fill("10:45");
  await out.getByLabel("Flight number (optional)").fill("U2 8211");
  await flightForm.getByRole("group", { name: "Flight back" }).getByLabel("Departs").fill("18:20");
  await flightForm.getByLabel("Confirmation code (optional)").fill("TEST01");
  await flightForm.getByRole("button", { name: "Save flight" }).click();
  await expect(flightForm).toBeHidden();
  await expect(flights.getByLabel("Your flights")).toContainText("7:10 am → 10:45 am");

  // Step 2: a place to stay. Pick a neighborhood; the cost follows it.
  await page.getByRole("button", { name: "Next: a place to stay" }).click();
  await expect(page).toHaveURL(/step=stay/);
  const stay = page.getByRole("region", { name: "Where to stay" });
  await stay.getByRole("radio", { name: /Termini/ }).click();
  await expect(stay.getByRole("radio", { name: /Termini/ })).toHaveAttribute("aria-checked", "true");
  await expect(stay.getByRole("link", { name: /Booking/ })).toHaveAttribute("href", /checkin=2027-03-12&checkout=2027-03-15/);
  await page.getByRole("button", { name: "Skip for now" }).click();

  // Step 3: pick what to see off the map or the list, most popular first.
  await expect(page).toHaveURL(/step=pick/);
  const list = page.getByRole("complementary", { name: "Places in Rome" });
  for (const name of ["Colosseum", "Pantheon", "Vatican Museums", "Borghese Gallery", "Trevi Fountain", "Spanish Steps", "Capuchin Crypt", "Centrale Montemartini"]) {
    await list.getByRole("button", { name: `Pick ${name}` }).click();
  }
  await expect(list.getByRole("button", { name: "Remove Colosseum from your picks" })).toBeVisible();
  const tray = page.getByLabel("Your picks", { exact: true });
  await expect(tray).toContainText("Colosseum");
  await expect(tray).toContainText("Pantheon");
  await expect(page.getByRole("region", { name: /^Map of Rome with 8 picked places$/ })).toBeVisible();

  // Step 4: Abroad! builds the itinerary from the picks, and every card can still move.
  await page.getByRole("button", { name: "Build my itinerary with 8" }).click();
  await expect(page).toHaveURL(/step=days/);
  const plan = page.getByRole("region", { name: "Your itinerary" });
  const board = plan.getByRole("list", { name: "Your 4 days in Rome" });
  await expect(board.getByRole("listitem", { name: "To place" })).not.toContainText("Colosseum");
  await expect(board.getByRole("button", { name: /^Colosseum at \d{1,2}:\d\d [ap]m: show on the map$/ })).toBeVisible();
  await expect(plan.getByText(/Arriving 10:45 am, flying home 6:20 pm/)).toBeVisible();

  // Any card moves from its menu as well as by dragging.
  // (Pantheon may already be on any day, so take the first other day the menu offers.)
  await board.getByRole("button", { name: "Move Pantheon" }).click();
  const target = board.getByRole("button", { name: /^To day \d/ }).first();
  const day = (await target.innerText()).match(/day (\d)/)![1];
  await target.click();
  await expect(board.getByRole("listitem", { name: `Day ${day}` })).toContainText("Pantheon");
  await plan.getByRole("button", { name: "More" }).click();
  await expect(plan.getByRole("button", { name: /^Clear the days/ })).toBeVisible();
  await page.keyboard.press("Escape");

  // One day, hour by hour.
  const hours = page.locator(".hbh");
  await board.getByRole("button", { name: "Day 2: see the hours" }).click();
  await expect(plan.getByRole("radio", { name: /^Day 2/ })).toHaveAttribute("aria-checked", "true");
  await expect(hours.getByText(/min (walk|by transit) to /).first()).toBeVisible();
  await expect(hours.getByText(/Lunch (at|near) /).first()).toBeVisible();
  await expect(hours.getByText(/^Sunset \d{1,2}:\d\d pm$/).first()).toBeVisible();
  await expect(page.getByRole("region", { name: /^Map of Rome with \d+ planned stops$/ })).toBeVisible();
  // A middle day can go to one of the guide's day trips.
  await hours.getByLabel("Spend the day").selectOption({ label: "Day trip to Pompeii, 2 h 30 min each way" });
  await expect(hours.getByRole("heading", { name: "Day in Pompeii" })).toBeVisible();
  await hours.getByLabel("Spend the day").selectOption({ label: "In Rome" });
  await expect(hours.getByRole("heading", { name: "Day in Pompeii" })).toHaveCount(0);
  // Arrival, flight home and pace sit in one sentence until the student asks to change them.
  await plan.getByRole("radio", { name: /^Whole trip/ }).click();
  await expect(hours.getByLabel("Arrive, day 1")).toHaveCount(0);
  await hours.getByRole("button", { name: "Change" }).click();
  await hours.getByLabel("Arrive, day 1").fill("09:30");
  await hours.getByRole("button", { name: "Done" }).click();
  await expect(hours.getByText(/Arriving 9:30 am/)).toBeVisible();

  // Step 5: before you go. Only now come the pass, the cost and the guide's tips.
  await page.getByRole("button", { name: "Next: before you go" }).click();
  await expect(page).toHaveURL(/step=go/);
  const ticket = page.getByRole("region", { name: "Trip to Rome" });
  await expect(ticket).toContainText("LON");
  await expect(ticket).toContainText("ROM");
  await expect(ticket).toContainText(/€\d+/);
  // Building the days made it planned on its own.
  await expect(ticket).toContainText("Planned");
  const cost = page.getByRole("region", { name: "What it costs" });
  await expect(cost.getByText("€78")).toBeVisible(); // 3 nights at €26 in Termini
  await expect(cost.getByText(/safe spend of \$[\d,]+ per weekend/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Good to know in Rome" })).toContainText("From the airport");

  // Book it.
  await page.getByRole("radio", { name: "Booked" }).click();
  await expect(ticket).toContainText("Booked");

  // The trip pass: the flight, the bed and today's plan on one screen.
  await page.getByRole("link", { name: "Trip pass" }).click();
  await expect(page).toHaveURL(/\/trip\/pass\?w=w4$/);
  const passFlights = page.getByRole("region", { name: "Flights" });
  await expect(passFlights).toContainText("10:45 am");
  await expect(passFlights).toContainText("TEST01");
  await expect(page.getByRole("region", { name: "Your days" }).getByRole("link", { name: /^Colosseum/ })).toBeVisible();

  // Back on the map the board shows Rome booked, and the plan survives a reload.
  await page.getByRole("navigation", { name: "Screens" }).getByRole("link", { name: "Map" }).click();
  await expect(page.getByRole("button", { name: /^March 12 to 15, Rome, .*Booked/ })).toBeVisible();
  await page.goto("/trip?w=w4");
  await expect(page).toHaveURL(/\/trip\?w=w4$/);
  await expect(page.getByRole("list", { name: "Your 4 days in Rome" }).getByRole("button", { name: /^Colosseum at / })).toBeVisible();
});

test("the budget turns spending into a safe spend per weekend", async ({ page }) => {
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await page.getByRole("link", { name: "Budget" }).click();
  await expect(page.getByRole("heading", { name: "Budget", level: 1 })).toBeVisible();

  const safe = page.locator(".tile-hero dd");
  const before = await safe.innerText();
  expect(before).toMatch(/^\$[\d,]+$/);

  // Logging an expense in another currency lowers what is left.
  // Logging sits with the safe spend, the one action the screen leads with.
  const expenses = page.getByRole("region", { name: "Expenses" });
  const card = page.getByRole("region", { name: "Safe to spend" });
  const log = page.getByRole("dialog", { name: "Log an expense" });
  await card.getByRole("button", { name: "Log expense" }).click();
  await log.getByLabel("Amount").fill("200");
  await log.getByLabel("Currency").selectOption("EUR");
  await log.getByRole("radio", { name: "Fun" }).click();
  await log.getByLabel("Note (optional)").fill("Concert");
  await log.getByRole("button", { name: "Log expense" }).click();
  await expect(log).toBeHidden();
  await expect(expenses.getByText("Concert")).toBeVisible();
  await expect(expenses.getByText("$216")).toBeVisible(); // €200 at the sample rate
  await expect(safe).not.toHaveText(before);

  // An empty amount is refused with a plain instruction.
  await card.getByRole("button", { name: "Log expense" }).click();
  await log.getByRole("button", { name: "Log expense" }).click();
  await expect(log.getByText("Add an amount above zero.")).toBeVisible();
  await page.keyboard.press("Escape");

  // The pace is summed up in a line; the chart, with a text alternative, opens under it.
  await expect(page.getByText(/(more left than|less left than|Right on) an even pace\.$/)).toBeVisible();
  await page.getByText("Spending pace").click();
  await expect(page.getByRole("img", { name: /Money left over the semester/ })).toBeVisible();
});

test("the schedule suggests long weekends and flags exam clashes", async ({ page }) => {
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await page.getByRole("link", { name: "Schedule" }).click();
  await expect(page.getByRole("heading", { name: "Your schedule" })).toBeVisible();

  // Demo classes run Monday to Thursday, so free Fridays show up as suggestions.
  const windows = page.getByRole("region", { name: "Your free weekends" });
  await expect(windows.getByText("7 free")).toBeVisible();
  await expect(windows.getByText("7 more long weekends fit your timetable.")).toBeVisible();
  await windows.getByRole("button", { name: "Choose" }).click();
  const suggestions = page.getByRole("dialog", { name: "Long weekends" });
  await expect(suggestions.getByText("No Friday class").first()).toBeVisible();
  await suggestions.getByRole("button", { name: "Add", exact: true }).first().click();
  await page.keyboard.press("Escape");
  await expect(windows.getByText("8 free")).toBeVisible();

  // An exam inside a window gets flagged.
  await page.getByRole("button", { name: /^Exams 2 exams/ }).click();
  const dates = page.getByRole("dialog", { name: "Exams" });
  await dates.getByLabel("Name (optional)").fill("Mock exam");
  await dates.getByLabel("From").fill("2027-03-13");
  await dates.getByRole("button", { name: "Add exam" }).click();
  await expect(dates.getByText("Mock exam")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(windows.getByText(/One weekend clashes/)).toBeVisible();
});

test("friends appear by weekend, and nudges can be dismissed or acted on", async ({ page }) => {
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/$/);

  // The map's card offers suggestions, one at a time.
  // (The card cross-fades when it changes, so always read the newest one.)
  const card = page.locator(".nudge").last();
  const counter = card.locator(".nudge-kind .mono");
  await expect(counter).toHaveText(/^1 of \d+$/);
  const total = Number((await counter.innerText()).split(" of ")[1]);
  expect(total).toBeGreaterThan(1);

  // The next step leads, and it can't be put off.
  await expect(card.locator(".nudge-kind")).toContainText("Next step");
  await expect(card.getByRole("button", { name: "Not now" })).toHaveCount(0);
  await card.getByRole("button", { name: "Next suggestion" }).click();
  await expect(counter).toHaveText(`2 of ${total}`);

  // "Not now" removes a suggestion for good.
  await card.getByRole("button", { name: "Not now" }).click();
  if (total > 2) await expect(counter).toHaveText(`2 of ${total - 1}`);
  await page.reload();
  await expect(card.locator(".nudge-text")).toBeVisible();
  await expect(counter).toHaveText(`1 of ${total - 1}`);

  // Page through to the friend overlap and open that trip.
  for (let i = 0; i < total; i++) {
    if (await card.getByText("Noor's in Amsterdam when you are, Feb 19–22.").isVisible()) break;
    await card.getByRole("button", { name: "Next suggestion" }).click();
  }
  await expect(card.getByText("Noor's in Amsterdam when you are, Feb 19–22.")).toBeVisible();
  await card.getByRole("button", { name: "Open trip" }).click();
  await expect(page).toHaveURL(/\/trip\?w=w3$/);
  // Who else is there shows with the trip's details, on the last step.
  await page
    .getByRole("navigation", { name: "Plan this trip" })
    .getByRole("button", { name: /^Before you go/ })
    .click();
  await expect(page.getByRole("list", { name: "Friends in Amsterdam then" })).toContainText("Noor is in Amsterdam then.");

  // Friends screen: who's where, by weekend.
  // Friends and Stamps sit under More.
  await page.getByRole("navigation", { name: "Screens" }).getByRole("button", { name: "More" }).click();
  await page.getByRole("navigation", { name: "Screens" }).getByRole("link", { name: "Friends" }).click();
  await expect(page.getByRole("heading", { name: "Friends", level: 1 })).toBeVisible();
  const table = page.getByRole("table");
  await expect(table.getByRole("columnheader")).toHaveText(["Weekend", "You", "Maya", "Sam", "Priya", "Leo", "Noor"]);
  // The table needs a column per friend, so on a laptop it gets the wide side and every friend shows.
  const where = (await page.getByRole("region", { name: /^Who.s where, by weekend/ }).boundingBox())!;
  const list = (await page.getByRole("region", { name: "Your friends" }).boundingBox())!;
  expect(where.width).toBeGreaterThan(list.width);
  await expect(table.getByRole("columnheader", { name: "Noor" })).toBeInViewport({ ratio: 1 });
  const amsterdamWeekend = table.getByRole("row", { name: /Feb 19–22/ });
  await expect(amsterdamWeekend).toContainText("same city as you");

  // Add a ghost friend with a trip; both show up.
  const friends = page.getByRole("region", { name: "Your friends" });
  await friends.getByRole("button", { name: "Not on Abroad!? Add them yourself" }).click();
  await friends.getByRole("button", { name: "Add friend" }).click();
  await expect(friends.getByText("Add your friend's name.")).toBeVisible();
  await friends.getByLabel("Friend’s name").fill("Ava");
  await friends.getByLabel("Studying in").selectOption("vienna");
  await friends.getByRole("button", { name: "Can host me there" }).click();
  await friends.getByRole("button", { name: "Add friend" }).click();
  await expect(friends.getByText("Studying in Vienna, can host")).toBeVisible();
  await expect(table.getByRole("columnheader", { name: "Ava" })).toBeVisible();

  await friends.getByRole("button", { name: "Add a trip for Ava" }).click();
  await friends.getByLabel("Where Ava is going").selectOption("rome");
  await friends.getByLabel("From").fill("2027-03-12");
  await friends.getByLabel("To", { exact: true }).fill("2027-03-14");
  await friends.getByRole("button", { name: "Save trip" }).click();
  await expect(friends.getByRole("list", { name: "Ava's trips" })).toContainText("Rome");
  // You have Rome that weekend too, so Ava is marked as with you.
  await expect(
    table
      .getByRole("row", { name: /Mar 12–15/ })
      .getByRole("cell")
      .last(),
  ).toContainText("same city as you");

  // On a phone the screens sit in a bar along the bottom; the rest open from More.
  await page.setViewportSize({ width: 390, height: 844 });
  const screens = page.getByRole("navigation", { name: "Screens" });
  await expect(screens.getByRole("link", { name: "Budget" })).toBeInViewport();
  await expect(screens.getByRole("link", { name: "Stamps" })).toBeHidden();
  await screens.getByRole("button", { name: /^More/ }).click();
  await screens.getByRole("link", { name: "Stamps" }).click();
  await expect(page).toHaveURL(/\/stamps$/);
  await screens.getByRole("link", { name: "Budget" }).click();
  await expect(page).toHaveURL(/\/budget$/);
});

test.describe("offline", () => {
  test.use({ serviceWorkers: "allow" });

  test("the app still opens with no connection", async ({ page, context }) => {
    await page.goto("/onboarding");
    await page.getByRole("button", { name: "Try the demo" }).click();
    await expect(page.getByRole("button", { name: /^February 5 to 7, Dublin/ })).toBeVisible();

    // Wait for the service worker to finish caching and take control, then reload
    // once online so every request for this page has passed through it.
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise<void>((resolve) => navigator.serviceWorker.addEventListener("controllerchange", () => resolve(), { once: true }));
      }
    });
    await page.reload();
    await expect(page.getByRole("button", { name: /^February 5 to 7, Dublin/ })).toBeVisible();

    await context.setOffline(true);
    await page.reload();
    // The saved semester and the whole screen come back from the device.
    await expect(page.getByRole("button", { name: /^February 5 to 7, Dublin/ })).toBeVisible();
    await expect(page.getByRole("slider", { name: "Semester timeline" })).toBeVisible();

    // Another screen that was never opened also works offline.
    await page.goto("/budget");
    await expect(page.getByRole("heading", { name: "Budget", level: 1 })).toBeVisible();
    await expect(page.locator(".tile-hero dd")).toHaveText(/^\$[\d,]+$/);
  });
});

test("stamps, Wrapped and the home summary reflect the semester", async ({ page }) => {
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Try the demo" }).click();

  // Home summary: the next committed trip, money left, windows left, countries.
  const summary = page.getByRole("list", { name: "Your semester at a glance" });
  await expect(summary.getByRole("link", { name: /^Dublin in 4 days$/ })).toBeVisible();
  await expect(summary.getByRole("link", { name: /^\$[\d,]+ left$/ })).toBeVisible();
  await expect(summary.getByRole("link", { name: "4 free weekends left" })).toBeVisible();
  // No countries yet, so the summary leaves that line out; stamps are a page of their own.
  await expect(summary.getByRole("link", { name: /countries visited/ })).toHaveCount(0);
  await page.getByRole("navigation", { name: "Screens" }).getByRole("button", { name: "More" }).click();
  await page.getByRole("navigation", { name: "Screens" }).getByRole("link", { name: "Stamps" }).click();

  // Stamp book: Edinburgh is earned, the rest are waiting.
  await expect(page.getByRole("heading", { name: "Stamp book", level: 1 })).toBeVisible();
  const earned = page.getByRole("region", { name: /^Earned/ });
  await expect(earned.getByRole("listitem")).toHaveText([/Edinburgh.*Jan 22–24/]);
  await expect(page.getByRole("img", { name: "Rome stamp, not earned yet" })).toBeVisible();

  // Wrapped: so far it is one trip; the preview counts the whole plan.
  await page.getByRole("link", { name: "See your semester recap" }).click();
  await expect(page.getByRole("heading", { name: "Your semester in London", level: 1 })).toBeVisible();
  const numbers = page.locator(".wrapped-numbers");
  await expect(numbers).toContainText("1trip");
  await expect(page.getByText(/^My semester in London: 1 trip, 1 country, [\d,]+ km\. Edinburgh\./)).toBeVisible();
  await page.getByRole("radio", { name: "If the whole plan happens" }).click();
  await expect(numbers).toContainText("7trips");
  await expect(page.getByRole("heading", { name: "Better with friends" })).toBeVisible();
});

test("city guides: browse, read a researched guide, and add it to the wishlist", async ({ page }) => {
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await page.getByRole("navigation", { name: "Screens" }).getByRole("link", { name: "Cities" }).click();

  // Every city is listed; search finds one by its local name.
  await expect(page.getByRole("heading", { name: "Cities", level: 1 })).toBeVisible();
  await expect(page.getByText(/^150 study-abroad cities, each with a full guide\./)).toBeVisible();
  await page.getByLabel("Find a city").fill("Firenze");
  await page.getByRole("link", { name: /^Florence/ }).click();

  // A researched guide: the key facts up top, a map of its places, then sections.
  await expect(page.getByRole("heading", { name: "Florence", level: 1 })).toBeVisible();
  await expect(page.getByText("Auto-researched")).toBeVisible();
  await expect(page.getByLabel("Florence at a glance")).toContainText("From FLR");
  await expect(page.getByRole("region", { name: /^Map of Florence: \d+ places from this guide$/ })).toBeVisible();

  // Long lists show their best few, then Show all.
  await page.getByRole("button", { name: /^See & do/ }).click();
  await expect(page).toHaveURL(/topic=see/);
  const drawer = page.getByRole("dialog", { name: /^Florence: / });
  const see = drawer.locator("#see");
  await expect(see.locator(".gx-sights > li:visible")).toHaveCount(4);
  await see.getByRole("button", { name: /^Show all \d+ sights$/ }).click();
  await expect(see.locator(".gx-sights > li:visible")).not.toHaveCount(4);

  // The drawer's title switches topic; each leads with the essentials, the sourced detail opens on demand.
  await drawer.getByLabel("Topic in the Florence guide").selectOption("around");
  await expect(page).toHaveURL(/topic=around/);
  const around = drawer.locator("#around");
  await expect(around).toContainText("Tram: T2 Vespucci");
  await around.getByText("All details and sources").click();
  const tram = around.getByRole("listitem").filter({ hasText: "T2 Vespucci" }).last();
  await expect(tram).toContainText("20 min · €2");
  await expect(tram).toContainText("Verified");
  await expect(tram.getByRole("link", { name: "florence-on-line.com" })).toBeVisible();
  await expect(around.getByRole("listitem").filter({ hasText: "PisaMover" }).last()).toContainText("Not checked yet");
  await expect(around.getByRole("heading", { name: "Entry for US citizens" })).toBeVisible();

  // Cannabis law is headed as law, comes from the country record, and can be hidden.
  // It sits in a fold under Need to know, so the section leads with the everyday facts.
  await drawer.getByLabel("Topic in the Florence guide").selectOption("know");
  await drawer.locator("#know").getByText("Laws and fines").click();
  await expect(drawer.getByRole("heading", { name: "Laws & safety" })).toBeVisible();
  await expect(drawer.getByText("General information, not legal advice.")).toBeVisible();
  await expect(drawer.getByText(/Recreational cannabis is illegal/)).toBeVisible();
  await drawer.getByRole("button", { name: "Show cannabis laws" }).click();
  await expect(drawer.getByText(/Recreational cannabis is illegal/)).toBeHidden();

  // Sources live behind "About this guide"; Back closes the drawer.
  await drawer.getByLabel("Topic in the Florence guide").selectOption("about");
  await expect(drawer.getByText("Weather data by Open-Meteo.com, CC BY 4.0.")).toBeVisible();
  await page.goBack();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(/\/city\?id=florence$/);

  // Add it to the wishlist from the guide.
  await page.getByRole("group", { name: "Add Florence as" }).getByRole("button", { name: "Must" }).click();
  await expect(page.getByText(/^On your wishlist, number \d+$/)).toBeVisible();

  // The tab names the guide, through its drawers, and goes back to the list's name with the list.
  await expect(page).toHaveTitle("Florence guide | Abroad!");
  await page.getByRole("button", { name: /^See & do/ }).click();
  await expect(page).toHaveURL(/topic=see/);
  await expect(page).toHaveTitle("Florence guide | Abroad!");
  await page.keyboard.press("Escape");
  await page.getByRole("navigation", { name: "Screens" }).getByRole("link", { name: "Cities" }).click();
  await expect(page).toHaveURL(/\/city$/);
  await expect(page).toHaveTitle("City guides | Abroad!");

  // Every city in the catalog now has a guide; an unknown id says so.
  await page.goto("/city?id=atlantis");
  await expect(page.getByText(/There is no city called/)).toBeVisible();
});

test("a wrong link lands on a page with a way back", async ({ page }) => {
  const res = await page.goto("/no/such/page");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "That page isn't here", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Browse cities" }).click();
  await expect(page).toHaveURL(/\/city$/);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  /** How far the page can scroll sideways. Zero means everything fits the screen. */
  const sideways = (page: Page) =>
    page.evaluate(() => {
      const main = document.querySelector("main")!;
      return Math.max(main.scrollWidth - main.clientWidth, document.documentElement.scrollWidth - window.innerWidth);
    });

  test("setup and every screen fit the screen's width", async ({ page }) => {
    // The setup card holds two date fields side by side; it must not grow past the screen.
    await page.goto("/onboarding");
    const card = (await page.locator(".dock .sheet").boundingBox())!;
    expect(card.x + card.width).toBeLessThanOrEqual(375);
    await expect(page.getByRole("button", { name: "Next" })).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "Try the demo" }).click();
    await expect(page).toHaveURL(/\/$/);

    // The open board fits under the top bar: the logo stays clear of the cards.
    await page.getByRole("button", { name: /^Show \d+ departures$/ }).click();
    const logo = (await page.getByRole("link", { name: "Abroad! home" }).boundingBox())!;
    const dock = (await page.locator(".dock > *").first().boundingBox())!;
    expect(dock.y).toBeGreaterThanOrEqual(logo.y + logo.height);

    // Budget: the pace chart opens inside its panel instead of widening the page.
    await page.getByRole("navigation", { name: "Screens" }).getByRole("link", { name: "Budget" }).click();
    await page.getByText("Spending pace").click();
    await expect(page.getByRole("img", { name: /Money left over the semester/ })).toBeVisible();
    expect(await sideways(page)).toBe(0);

    // Friends: the wide table scrolls inside its own box.
    for (const path of ["/friends", "/schedule", "/city", "/stamps", "/wrapped", "/trip?w=w4&step=flight", "/trip/pass?w=w2"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await sideways(page), path).toBe(0);
    }
  });

  test("night mode is on from the first paint, and the tab names the trip", async ({ page }) => {
    await page.goto("/onboarding");
    await page.getByRole("button", { name: "Try the demo" }).click();
    await page.getByRole("button", { name: "Night mode" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");

    // The tab is named for the trip, and stays that way from step to step.
    await page.goto("/trip?w=w4&step=flight");
    await expect(page).toHaveTitle(/^Rome, Mar 12–15 \| Abroad!$/);
    await page.getByRole("button", { name: "Skip for now" }).click();
    await expect(page).toHaveURL(/step=stay$/);
    await expect(page).toHaveTitle(/^Rome, Mar 12–15 \| Abroad!$/);

    // The trip pass sends "add where you're staying" to the stay step, not the flight step.
    // Opened directly, its links are still styled as links: shared styles don't depend on the route you came from.
    await page.goto("/trip/pass?w=w4");
    const addStay = page.getByRole("link", { name: /Add where you.re staying/ });
    await expect(addStay).toHaveCSS("text-decoration-line", "underline");
    await addStay.click();
    await expect(page).toHaveURL(/step=stay$/);

    // Every page ends clear of the bottom bar.
    const pad = await page.locator(".page-body.trip").evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
    const bar = (await page.getByRole("navigation", { name: "Screens" }).boundingBox())!;
    expect(pad).toBeGreaterThanOrEqual(bar.height + 16);

    // A full load with the app's own scripts blocked: only the script in the page itself can have set the theme.
    await page.route("**/_next/static/**/*.js", (route) => route.abort());
    await page.goto("/schedule", { waitUntil: "commit" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  });
});
