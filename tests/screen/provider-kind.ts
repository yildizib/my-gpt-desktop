import type { Locator, Page } from "@playwright/test";

/** Chooses a kind in the searchable Kind box of the Add provider form. */
export async function chooseKind(scope: Page | Locator, title: string) {
  await scope.getByRole("combobox", { name: "Kind" }).click();
  await scope.getByRole("option", { name: title, exact: true }).click();
}

/** Opens the Kind list and returns its options. */
export async function kindOptions(scope: Page | Locator) {
  await scope.getByRole("combobox", { name: "Kind" }).click();
  return scope.getByRole("option");
}
