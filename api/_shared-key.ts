// Who may spend the site's own Gemini key (GEMINI_API_KEY).
//
// The planner is free and open to the public, so the shared key is closed to free accounts:
// their AI requests must carry their own Gemini key (x-user-ai-key, see _user-key.ts).
// Anonymous callers never get this far (the gateway answers 401 before any key is read).
//
// Allowed on the shared key:
//   - owner accounts (OWNER_USER_IDS / OWNER_EMAILS, see _usage.ts isOwner)
//   - paid and superuser accounts, when that can be proven from the verified session or from Clerk
//   - local development with ALLOW_ANON=true (user "anonymous")
// Everything else is refused, including a plan that could not be looked up (fail closed).

import { isOwner, resolvePlan } from "./_usage.js";

export const OWN_KEY_REQUIRED_CODE = "OWN_KEY_REQUIRED";
export const OWN_KEY_REQUIRED_MESSAGE =
  "AI features run on your own Google Gemini key. It is free to create: add it in Settings and the AI works right away.";

export async function mayUseSharedKey(
  userId: string,
  claims: Record<string, unknown> | undefined,
  deps: { resolve?: typeof resolvePlan } = {}
): Promise<boolean> {
  if (process.env.ALLOW_ANON === "true" && userId === "anonymous") return true;
  if (isOwner(userId, claims)) return true;
  return (await (deps.resolve ?? resolvePlan)(claims, userId)) === "paid";
}
