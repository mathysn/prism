import { type Page, expect, test } from "@playwright/test";
import { mockApi, openAccount, password, user } from "./mock-api";

const emailField = (page: Page) => page.getByLabel("Email");
const passwordField = (page: Page) => page.getByLabel("Mot de passe", { exact: true });
const submit = (page: Page) => page.getByRole("button", { name: "Se connecter" });

test("signs in, then signs out from the account menu", async ({ page, isMobile }) => {
  await mockApi(page);
  await page.goto("/");
  await expect(page).toHaveURL("/connexion");
  await expect(page.getByRole("heading", { name: "Bon retour" })).toBeVisible();

  await emailField(page).fill(user.email);
  await passwordField(page).fill(password);
  await submit(page).click();

  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: "Tes dossiers arrivent ici" })).toBeVisible();
  const account = await openAccount(page, isMobile);
  await expect(account).toContainText(user.email);
  await account.getByRole(isMobile ? "button" : "menuitem", { name: "Se déconnecter" }).click();

  await expect(page.getByRole("heading", { name: "Bon retour" })).toBeVisible();
  await expect(page).toHaveURL("/connexion");
});

test("validates the fields before sending", async ({ page }) => {
  await mockApi(page);
  await page.goto("/connexion");
  await submit(page).click();
  await expect(page.getByText("Saisis une adresse email valide.")).toBeVisible();
  await expect(emailField(page)).toBeFocused();

  await emailField(page).fill(user.email);
  await submit(page).click();
  await expect(page.getByText("Saisis ton mot de passe.")).toBeVisible();
});

test("explains a wrong password, then the attempts left, then the pause", async ({ page }) => {
  await mockApi(page);
  await page.goto("/connexion");
  await emailField(page).fill(user.email);

  const error = page.getByRole("alert");
  await passwordField(page).fill("pas le bon");
  await submit(page).click();
  await expect(error).toHaveText("Email ou mot de passe incorrect.");
  await expect(passwordField(page)).toHaveAttribute("aria-invalid", "true");

  for (let i = 0; i < 2; i++) await submit(page).click();
  await expect(error).toHaveText(
    "Email ou mot de passe incorrect. Encore 2 essais avant une pause d'une minute.",
  );

  for (let i = 0; i < 3; i++) await submit(page).click();
  await expect(error).toHaveText("Trop de tentatives. Réessaie dans 42 s.");
});

test("toggles the password visibility", async ({ page }) => {
  await mockApi(page);
  await page.goto("/connexion");
  await passwordField(page).fill(password);
  await page.getByRole("button", { name: "Afficher le mot de passe" }).click();
  await expect(passwordField(page)).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Masquer le mot de passe" }).click();
  await expect(passwordField(page)).toHaveAttribute("type", "password");
});

test("opens the user menu from the keyboard and closes it with Escape", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "The account is in the Plus sheet on mobile");
  await mockApi(page, { signedIn: true });
  await page.goto("/");

  const trigger = page.getByRole("button", { name: "Compte de Mathys Nourry" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitemradio", { name: "Système" })).toBeFocused();
  await expect(page.getByRole("menuitemradio", { name: "Système" })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  await expect(trigger).toBeFocused();
});
