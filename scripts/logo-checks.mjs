import assert from "node:assert/strict";

const rgb = (value) =>
  value
    .match(/[\d.]+/g)
    .slice(0, 3)
    .map(Number);
const luminance = (value) =>
  rgb(value)
    .map((channel) => {
      const s = channel / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    })
    .reduce(
      (sum, channel, i) => sum + channel * [0.2126, 0.7152, 0.0722][i],
      0,
    );
const contrast = (a, b) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

export async function assertAdaptiveLogo(page, selector = ".brand-mark svg") {
  const state = await page
    .locator(selector)
    .first()
    .evaluate((svg) => {
      const paths = svg.querySelectorAll("path");
      const surface = svg.closest(
        ".color-preview, .sidebar, .desktop-window, .welcome, .loading-screen",
      );
      const root = getComputedStyle(document.documentElement);
      return {
        namespace: svg.namespaceURI,
        paths: paths.length,
        ink: getComputedStyle(paths[0]).fill,
        cutout: getComputedStyle(paths[1]).fill,
        background: getComputedStyle(surface).backgroundColor,
        filter: getComputedStyle(svg).filter,
        imageCount: svg.parentElement.querySelectorAll("img").length,
        icon: document.querySelector('link[rel="icon"]').href,
        rootInk: root.getPropertyValue("--logo-ink").trim(),
        rootCutout: root.getPropertyValue("--logo-cutout").trim(),
      };
    });
  assert.equal(state.namespace, "http://www.w3.org/2000/svg");
  assert.equal(state.paths, 2);
  assert.equal(state.imageCount, 0);
  assert.equal(state.filter, "none");
  assert.deepEqual(
    rgb(state.cutout),
    rgb(state.background),
    "The logo counter blends into its actual surface",
  );
  assert.ok(
    contrast(state.ink, state.background) >= 4.5,
    `Logo contrast is readable: ${JSON.stringify(state)}`,
  );
  assert.ok(
    contrast(state.ink, state.cutout) >= 4.5,
    "The monogram counter remains distinct",
  );
  assert.ok(
    state.icon.startsWith("data:image/svg+xml,"),
    "The theme icon stays SVG",
  );
  const icon = decodeURIComponent(
    state.icon.slice(state.icon.indexOf(",") + 1),
  );
  assert.ok(
    icon.includes(`fill="${state.rootInk}"`) &&
      icon.includes(`fill="${state.rootCutout}"`),
    "The SVG icon follows the applied palette",
  );
  return state;
}
