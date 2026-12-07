import { createNeonAuth } from "@neondatabase/auth/next/server";
import { getNeonAuthBaseUrl, getNeonAuthCookieSecret } from "@/lib/config/env";

/**
 * Neon Auth is the identity/session boundary for web users.
 * Domain roles and academy memberships remain in our own tables.
 */
export const auth = createNeonAuth({
  baseUrl: getNeonAuthBaseUrl(),
  cookies: {
    secret: getNeonAuthCookieSecret(),
    sessionDataTtl: 300,
  },
});
