const PLACEHOLDER_VALUES = new Set([
  "",
  "tu_token_aqui",
  "tu_api_key_aqui",
  "postgresql://user:password@host/neondb?sslmode=require",
  "replace-with-a-long-random-secret",
  "replace-with-a-random-32-character-secret",
]);

export function isConfigured(value: string | undefined): value is string {
  return Boolean(value && !PLACEHOLDER_VALUES.has(value));
}

export function getAppUrl() {
  return process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
}

export function getPlatformOwnerEmail() {
  return process.env.PLATFORM_OWNER_EMAIL ?? "";
}

const LOCAL_NEON_AUTH_COOKIE_SECRET =
  "cracks-bot-local-development-cookie-secret-change-me";

export function getNeonAuthBaseUrl() {
  return process.env.NEON_AUTH_BASE_URL ??
    (process.env.NODE_ENV === "production" ? "" : "http://localhost:3000");
}

export function getNeonAuthCookieSecret() {
  return process.env.NEON_AUTH_COOKIE_SECRET ??
    (process.env.NODE_ENV === "production" ? "" : LOCAL_NEON_AUTH_COOKIE_SECRET);
}

export function isDemoMode() {
  return process.env.NODE_ENV !== "production" && process.env.APP_DEMO_MODE === "true";
}

export function getGeminiPrimaryModel() {
  return process.env.GEMINI_PRIMARY_MODEL ?? process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
}

/**
 * Compatibility alias for callers that still use the old function name.
 * New code should use getGeminiPrimaryModel().
 */
export function getGeminiModel() {
  return getGeminiPrimaryModel();
}

export function getGeminiSecondaryModel() {
  return process.env.GEMINI_SECONDARY_MODEL ?? "gemini-3.6-flash";
}

/**
 * Gemini is the primary voucher provider. AI_API_KEY remains a temporary
 * compatibility alias for environments created before the provider split.
 */
export function getGeminiApiKey() {
  return isConfigured(process.env.GEMINI_API_KEY)
    ? process.env.GEMINI_API_KEY
    : process.env.AI_API_KEY;
}

export function getGeminiSecondaryApiKey() {
  return isConfigured(process.env.GEMINI_SECONDARY_API_KEY)
    ? process.env.GEMINI_SECONDARY_API_KEY
    : process.env.AI_SECONDARY_API_KEY;
}

export function getNeonStorageConfig() {
  const clean = (value: string | undefined) => value?.trim() ?? "";

  return {
    bucket: clean(process.env.NEON_STORAGE_BUCKET),
    accessKeyId: clean(process.env.AWS_ACCESS_KEY_ID),
    secretAccessKey: clean(process.env.AWS_SECRET_ACCESS_KEY),
    endpoint: clean(process.env.AWS_ENDPOINT_URL_S3),
    region: clean(process.env.AWS_REGION) || "us-east-2",
  };
}

export function getTelegramBotUsername() {
  return process.env.TELEGRAM_BOT_USERNAME?.replace(/^@/, "") ?? "";
}
