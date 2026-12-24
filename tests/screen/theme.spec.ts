import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { chat, installTauriMock, message } from "./tauri-mock";

const PROTOTYPE = pathToFileURL(path.resolve("docs/wireframes/index.html")).href;

/** Parts of the layout that exist in both the prototype and the app, with the properties to compare. */
const PARTS: { selector: string; properties: string[] }[] = [
  {
    selector: ".app",
    properties: ["background-color", "color", "font-family", "font-size"],
  },
  {
    selector: ".side",
    properties: ["background-color", "border-right-color", "border-right-width", "width"],
  },
  {
    selector: ".btn-new",
    properties: [
      "background-color",
      "color",
      "border-top-color",
      "border-radius",
      "padding-top",
      "padding-left",
      "font-size",
      "font-weight",
    ],
  },
  {
    selector: ".search",
    properties: ["background-color", "border-radius", "padding-top", "padding-left", "font-size"],
  },
  { selector: ".group-title", properties: ["color", "font-size", "font-weight", "padding-top"] },
  {
    selector: ".chat-item",
    properties: ["border-radius", "font-size", "color", "height"],
  },
  { selector: ".chat-item.active", properties: ["background-color", "color"] },
  {
    selector: ".head",
    properties: ["border-bottom-color", "min-height", "padding-top", "padding-left"],
  },
  {
    selector: ".msg.user .txt",
    properties: [
      "background-color",
      "border-top-color",
      "border-radius",
      "padding-top",
      "padding-left",
    ],
  },
  {
    selector: ".msg.assistant .avatar",
    properties: ["background-color", "color", "width", "border-radius"],
  },
  { selector: ".who", properties: ["font-size", "font-weight"] },
  {
    selector: ".pill-select",
    properties: ["border-top-color", "border-radius", "padding-top", "padding-left"],
  },
  { selector: ".send", properties: ["background-color", "color", "border-radius", "padding-left"] },
  { selector: ".head h1", properties: ["font-size", "font-weight"] },
  {
    selector: ".composer .box",
    properties: ["background-color", "border-top-color", "border-radius", "padding-top"],
  },
];

async function computedStyles(page: import("@playwright/test").Page, theme: string) {
  return page.evaluate(
    ({ parts, theme }) => {
      document.documentElement.dataset.theme = theme;
      (document.activeElement as HTMLElement | null)?.blur();
      const result: Record<string, string> = {};
      for (const part of parts) {
        const element = document.querySelector(part.selector);
        for (const property of part.properties) {
          result[`${part.selector} ${property}`] = element
            ? getComputedStyle(element).getPropertyValue(property)
            : "<missing element>";
        }
      }
      return result;
    },
    { parts: PARTS, theme },
  );
}

for (const theme of ["light", "dark"] as const) {
  test(`E02_C31 the ${theme} theme matches the prototype in colors, spacing and type`, async ({
    page,
  }, testInfo) => {
    await page.goto(PROTOTYPE);
    await page.waitForSelector(".chat-item, .row");
    const prototype = await computedStyles(page, theme);
    await testInfo.attach(`prototype-${theme}`, {
      body: await page.screenshot(),
      contentType: "image/png",
    });

    await installTauriMock(page, {
      chats: [chat("c1", "First chat"), chat("c2", "Second chat")],
      messages: [message(1, "c1", "user", "hello"), message(2, "c1", "assistant", "hi there")],
    });
    await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
    await page.goto("/");
    await page.waitForSelector(".msg-item");
    const app = await computedStyles(page, theme);
    await testInfo.attach(`app-${theme}`, {
      body: await page.screenshot(),
      contentType: "image/png",
    });

    const differences = Object.keys(prototype)
      .filter((key) => prototype[key] !== "<missing element>" && prototype[key] !== app[key])
      .map((key) => `${key}: prototype ${prototype[key]} / app ${app[key]}`);
    expect(differences).toEqual([]);
  });
}
