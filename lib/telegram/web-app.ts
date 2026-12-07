import { createHmac, timingSafeEqual } from "node:crypto";
import { isConfigured } from "@/lib/config/env";

const MAX_INIT_DATA_AGE_SECONDS = 24 * 60 * 60;

export type TelegramWebAppUser = {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
};

function buildDataCheckString(params: URLSearchParams, includeSignature: boolean) {
  return [...params.entries()]
    .filter(
      ([key]) =>
        key !== "hash" && (includeSignature || key !== "signature"),
    )
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
}

export function validateTelegramWebAppInitData(
  initData: string,
  options: { maxAgeSeconds?: number } = {},
) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!isConfigured(botToken)) {
    throw new Error("TELEGRAM_BOT_TOKEN is not configured.");
  }

  const params = new URLSearchParams(initData);
  const receivedHash = params.get("hash");
  const authDate = Number(params.get("auth_date"));
  const userValue = params.get("user");

  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash) || !Number.isFinite(authDate) || !userValue) {
    throw new Error("Invalid Telegram Web App init data.");
  }

  const now = Math.floor(Date.now() / 1000);
  const maxAgeSeconds = options.maxAgeSeconds ?? MAX_INIT_DATA_AGE_SECONDS;
  if (authDate > now + 60 || now - authDate > maxAgeSeconds) {
    throw new Error("Expired Telegram Web App init data.");
  }

  const secretKey = createHmac("sha256", botToken).update("WebAppData").digest();
  const receivedBuffer = Buffer.from(receivedHash, "hex");
  const dataCheckStrings = [buildDataCheckString(params, true)];

  // Telegram's current payload may include the third-party `signature` field.
  // Keep compatibility with clients that calculate the bot HMAC without it.
  if (params.has("signature")) {
    dataCheckStrings.push(buildDataCheckString(params, false));
  }

  const isValid = dataCheckStrings.some((dataCheckString) => {
    const calculatedHash = createHmac("sha256", secretKey)
      .update(dataCheckString)
      .digest("hex");
    const calculatedBuffer = Buffer.from(calculatedHash, "hex");

    return (
      calculatedBuffer.length === receivedBuffer.length &&
      timingSafeEqual(calculatedBuffer, receivedBuffer)
    );
  });

  if (!isValid) {
    throw new Error("Telegram Web App signature mismatch.");
  }

  const user = JSON.parse(userValue) as TelegramWebAppUser;
  if (!user.id) {
    throw new Error("Telegram Web App user is missing.");
  }

  return user;
}
