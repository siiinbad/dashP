export async function changeWidgetPage(page, direction) {
  const status = page.locator(".widget-pagination [role=status]");
  const previous = await status.textContent();
  await page
    .getByRole("button", {
      name: direction === "next" ? "Next widgets" : "Previous widgets",
      exact: true,
    })
    .click();
  for (let attempt = 0; attempt < 100; attempt++) {
    if ((await status.textContent()) !== previous) {
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(resolve)),
      );
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("The widget page did not finish updating");
}
