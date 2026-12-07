import { config } from "dotenv";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { benchmarkVoucherProviders, getConfiguredVoucherBenchmarkVerifiers, type VoucherProvider } from "@/lib/ai/consensus";

config({ path: ".env.local" });
config();

const benchmarkArgs = process.argv.slice(2);
if (benchmarkArgs[0] === "--") benchmarkArgs.shift();
const onlyProviderValue = benchmarkArgs.find((arg) => arg.startsWith("--only="))?.slice("--only=".length).trim();
const onlyProvider = onlyProviderValue as VoucherProvider | undefined;
const redactSensitive = benchmarkArgs.includes("--redact-sensitive");
const positionalArgs = benchmarkArgs.filter((arg) => !arg.startsWith("--only=") && arg !== "--redact-sensitive");
const [imagePath, declaredAmountValue = "180", paymentMethod = "yape"] = positionalArgs;
// Synthetic 2x2 PNG: safe for provider smoke tests and large enough for Groq vision.
const NEUTRAL_PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAC0lEQVR4nGNgQAcAABIAAXfx+gAAAAAASUVORK5CYII=";

function mimeTypeForPath(filePath: string) {
  const extension = extname(filePath).toLowerCase();
  const mimeTypes: Record<string, string> = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
  };
  return mimeTypes[extension] ?? null;
}

async function main() {
  if (!imagePath) {
    throw new Error("Uso: pnpm ai:benchmark -- <voucher.jpg|png|webp> [monto] [yape|plin] o --neutral [monto] [yape|plin]");
  }

  const neutralSmoke = imagePath === "--neutral";
  const mimeType = neutralSmoke ? "image/png" : mimeTypeForPath(imagePath);
  if (!mimeType) throw new Error("La imagen debe ser JPG, PNG o WEBP.");

  const declaredAmount = Number(declaredAmountValue);
  if (!Number.isFinite(declaredAmount) || declaredAmount <= 0) {
    throw new Error("El monto declarado debe ser un número positivo.");
  }
  if (paymentMethod !== "yape" && paymentMethod !== "plin") {
    throw new Error("El medio de pago debe ser yape o plin.");
  }

  const bytes = neutralSmoke
    ? Buffer.from(NEUTRAL_PNG_BASE64, "base64")
    : await readFile(resolve(imagePath));
  const configured = onlyProvider
    ? getConfiguredVoucherBenchmarkVerifiers().filter((verifier) => verifier.provider === onlyProvider)
    : undefined;
  const result = await benchmarkVoucherProviders({
    imageBase64: bytes.toString("base64"),
    mimeType,
    declaredAmount,
    paymentMethod,
  }, configured);

  console.log(JSON.stringify({
    input: { imagePath: neutralSmoke ? "<neutral-2x2-png>" : imagePath, mimeType, declaredAmount, paymentMethod, onlyProvider: onlyProvider ?? null, redactSensitive },
    configuredProviders: result.configuredProviders,
    missingProviders: result.missingProviders,
    attempts: result.attempts.map((attempt) => ({
      provider: attempt.provider,
      model: attempt.model,
      pass: attempt.pass,
      ok: attempt.ok,
      error: attempt.error ?? null,
      diagnostic: attempt.diagnostic ?? null,
      verification: redactSensitive
        ? attempt.verification
          ? {
              isVoucher: attempt.verification.isVoucher,
              amount: attempt.verification.amount,
              currency: attempt.verification.currency,
              operationDate: attempt.verification.operationDate,
              confidence: attempt.verification.confidence,
              operationNumberPresent: Boolean(attempt.verification.operationNumber),
              recipientPresent: Boolean(attempt.verification.recipient),
              senderPresent: Boolean(attempt.verification.sender),
            }
          : null
        : attempt.verification ?? null,
    })),
  }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "No se pudo ejecutar el benchmark.");
  process.exitCode = 1;
});
