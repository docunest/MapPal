// Access the owner asked for (2026-12-03): Claude makes tokens and login links
// itself and hands the owner the link. Pure helpers, no IO.

export interface UserRef {
  id: string;
  email: string;
  name: string | null;
}

/** Find a user by email, or by name (case-insensitive). With one user, that one. */
export function pickUser(users: UserRef[], ref: string | undefined): UserRef | { error: string } {
  const q = (ref ?? "").trim().toLowerCase();
  if (!q) {
    if (users.length === 1) return users[0];
    return { error: `Say who: ${users.map((u) => u.name ?? u.email).join(", ") || "no users yet"}.` };
  }
  const hit =
    users.find((u) => u.email.toLowerCase() === q) ??
    users.find((u) => (u.name ?? "").trim().toLowerCase() === q) ??
    (() => {
      const part = users.filter((u) => (u.name ?? "").toLowerCase().includes(q) || u.email.toLowerCase().startsWith(q));
      return part.length === 1 ? part[0] : undefined;
    })();
  return hit ?? { error: `No user "${ref}". Users: ${users.map((u) => u.name ?? u.email).join(", ") || "none"}.` };
}

/** The clickable sign-in link for a magic-login token. */
export function loginLink(baseUrl: string, token: string): string {
  const url = new URL("/api/magic-login", baseUrl);
  url.searchParams.set("token", token);
  return url.toString();
}
