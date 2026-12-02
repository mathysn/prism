/** Sign-in page path; the page to return to rides in `?suite=`. */
export const SIGN_IN_PATH = "/connexion";
export const RETURN_TO_PARAM = "suite";

/** Sign-in URL that comes back to `returnTo` (path + search + hash) once signed in. */
export function signInUrl(returnTo: string): string {
  if (returnTo === "/" || !isSafeReturnTo(returnTo)) return SIGN_IN_PATH;
  return `${SIGN_IN_PATH}?${new URLSearchParams({ [RETURN_TO_PARAM]: returnTo }).toString()}`;
}

/** Only same-app paths: refuses absolute URLs and protocol-relative `//host`. */
export function isSafeReturnTo(value: string): boolean {
  return value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\");
}

/** Where to go after signing in, read from the sign-in page's search params. */
export function returnToFrom(search: URLSearchParams): string {
  const value = search.get(RETURN_TO_PARAM);
  return value && isSafeReturnTo(value) && !value.startsWith(SIGN_IN_PATH) ? value : "/";
}
