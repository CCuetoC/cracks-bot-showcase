import {
  buildVoucherPrompt,
  parseVoucherVerification,
  verifyVoucherWithGemini,
  type VoucherInput,
  type VoucherVerification,
} from "@/lib/ai/verify-voucher";
import { getGeminiApiKey, getGeminiPrimaryModel, getGeminiSecondaryApiKey, getGeminiSecondaryModel, isConfigured } from "@/lib/config/env";
import { normalizeOperationNumber, normalizeVoucherCurrency } from "@/lib/payments/decision";

export type VoucherProvider = "gemini" | "groq" | "openrouter";

export type VoucherVerifier = {
  provider: VoucherProvider;
  model: string;
  verify: (input: VoucherInput) => Promise<VoucherVerification>;
};

export type VoucherVerificationAttempt = {
  provider: VoucherProvider;
  model: string;
  pass: number;
  ok: boolean;
  verification?: VoucherVerification;
  error?: "provider_error" | "empty_response" | "invalid_output";
  diagnostic?: "http_400" | "http_401" | "http_403" | "http_404" | "http_408" | "http_409" | "http_413" | "http_429" | "http_500" | "http_502" | "http_503" | "http_504" | "timeout" | "network_error" | "empty_response" | "invalid_output" | "provider_error";
};

export type VoucherConsensusResult = {
  status: "agreed" | "needs_review" | "unavailable";
  verification: VoucherVerification | null;
  autoApprovalEligible: boolean;
  reason: string;
  attempts: VoucherVerificationAttempt[];
};

const DEFAULT_MODELS: Record<Exclude<VoucherProvider, "gemini">, string> = {
  groq: "qwen/qwen3.8-27b",
  openrouter: "meta/muse-spark-1.3",
};

export const VOUCHER_BENCHMARK_PROVIDERS: VoucherProvider[] = [
  "gemini",
  "groq",
  "openrouter",
];

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : null;
}

function contentToText(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return null;

  const parts = value.map((part) => {
    if (typeof part === "string") return part;
    const record = asRecord(part);
    return typeof record?.text === "string" ? record.text : "";
  });
  const text = parts.join("").trim();
  return text || null;
}

function extractOpenAICompatibleText(payload: unknown) {
  const root = asRecord(payload);
  const choices = root?.choices;
  if (!Array.isArray(choices)) return null;
  const message = asRecord(asRecord(choices[0])?.message);
  return contentToText(message?.content);
}

const TRANSIENT_HTTP_STATUSES = new Set([408, 500, 502, 503, 504]);
const MAX_TRANSIENT_RETRIES = 1;
const TRANSIENT_RETRY_DELAY_MS = 500;
const MAX_RETRY_AFTER_MS = 3_000;

function waitForTransientRetry(attempt: number, retryAfterMs?: number | null) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, retryAfterMs ?? TRANSIENT_RETRY_DELAY_MS * 2 ** (attempt - 1));
  });
}

function getRetryAfterMs(response: Response) {
  const value = response.headers?.get("retry-after")?.trim();
  if (!value) return null;

  const seconds = Number(value);
  const delayMs = Number.isFinite(seconds)
    ? seconds * 1_000
    : Date.parse(value) - Date.now();
  if (!Number.isFinite(delayMs)) return null;
  return Math.min(Math.max(delayMs, 0), MAX_RETRY_AFTER_MS);
}

async function fetchJson(input: {
  url: string;
  apiKey: string;
  body: unknown;
  authHeader?: string;
}) {
  let attempt = 0;

  while (true) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45_000);

    try {
      const response = await fetch(input.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `${input.authHeader ?? "Bearer"} ${input.apiKey}`,
        },
        body: JSON.stringify(input.body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const retryAfterMs = response.status === 429 ? getRetryAfterMs(response) : null;
        const retryable = TRANSIENT_HTTP_STATUSES.has(response.status)
          || (response.status === 429 && retryAfterMs !== null);
        if (retryable && attempt < MAX_TRANSIENT_RETRIES) {
          attempt += 1;
          await waitForTransientRetry(attempt, retryAfterMs);
          continue;
        }
        throw new Error(`AI_PROVIDER_HTTP_${response.status}`);
      }

      return await response.json().catch(() => null);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") throw new Error("AI_PROVIDER_TIMEOUT");
      if (error instanceof Error && /^AI_PROVIDER_HTTP_\d{3}$/.test(error.message)) throw error;
      if (attempt < MAX_TRANSIENT_RETRIES) {
        attempt += 1;
        await waitForTransientRetry(attempt);
        continue;
      }
      throw new Error("AI_PROVIDER_NETWORK_ERROR");
    } finally {
      clearTimeout(timeout);
    }
  }
}

async function verifyOpenAICompatible(
  input: VoucherInput,
  config: {
    apiKey: string;
    endpoint: string;
    model: string;
    imageUrlFormat?: "object" | "string";
    useImageUrl?: boolean;
    maxTokensField?: "max_tokens" | "max_completion_tokens";
    maxTokens?: number;
    reasoningEffort?: "none";
    reasoning?: { effort: "low"; exclude: true };
  },
) {
  const imageDataUrl = `data:${input.mimeType};base64,${input.imageBase64}`;
  const imageSource = config.useImageUrl && input.imageUrl ? input.imageUrl : imageDataUrl;
  const maxTokens = config.maxTokensField === "max_completion_tokens"
    ? { max_completion_tokens: config.maxTokens ?? 1000 }
    : { max_tokens: config.maxTokens ?? 1000 };
  const payload = await fetchJson({
    url: config.endpoint,
    apiKey: config.apiKey,
    body: {
      model: config.model,
      temperature: 0,
      ...(config.reasoningEffort ? { reasoning_effort: config.reasoningEffort } : {}),
      ...(config.reasoning ? { reasoning: config.reasoning } : {}),
      ...maxTokens,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "user",
          content: [
            config.imageUrlFormat === "string"
              ? { type: "image_url", image_url: imageSource }
              : { type: "image_url", image_url: { url: imageSource } },
            { type: "text", text: buildVoucherPrompt(input) },
          ],
        },
      ],
    },
  });
  const text = extractOpenAICompatibleText(payload);
  if (!text) throw new Error("AI_PROVIDER_EMPTY_RESPONSE");
  return parseVoucherVerification(text);
}

function normalizeProvider(value: string | undefined): VoucherProvider | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  return ["gemini", "groq", "openrouter"].includes(normalized)
    ? normalized as VoucherProvider
    : null;
}

function providerModel(provider: VoucherProvider, role: "primary" | "secondary") {
  if (provider === "gemini") {
    return role === "secondary" ? getGeminiSecondaryModel() : getGeminiPrimaryModel();
  }
  const configured = {
    groq: process.env.GROQ_MODEL,
    openrouter: process.env.OPENROUTER_MODEL,
  }[provider];
  return configured?.trim() || DEFAULT_MODELS[provider];
}

function providerApiKey(provider: VoucherProvider, role: "primary" | "secondary") {
  if (provider === "gemini") {
    const secondaryKey = getGeminiSecondaryApiKey();
    return role === "secondary" && isConfigured(secondaryKey) ? secondaryKey : getGeminiApiKey();
  }
  return {
    groq: process.env.GROQ_API_KEY,
    openrouter: process.env.OPENROUTER_API_KEY,
  }[provider];
}

function chatCompletionsEndpoint(value: string) {
  const endpoint = value.replace(/\/+$/, "");
  return endpoint.endsWith("/chat/completions") ? endpoint : `${endpoint}/chat/completions`;
}

function createConfiguredVerifier(provider: VoucherProvider, role: "primary" | "secondary") {
  const apiKey = providerApiKey(provider, role);
  const model = providerModel(provider, role);
  if (!isConfigured(apiKey) || !model) return null;

  if (provider === "gemini") {
    return {
      provider,
      model,
      verify: (input: VoucherInput) => verifyVoucherWithGemini(input, { apiKey, model }),
    } satisfies VoucherVerifier;
  }

  const endpoint = provider === "groq"
    ? "https://api.groq.com/openai/v1/chat/completions"
    : chatCompletionsEndpoint(process.env.OPENROUTER_API_URL || "https://openrouter.ai/api/v1");

  return {
    provider,
    model,
    verify: (input: VoucherInput) => verifyOpenAICompatible(input, {
      apiKey,
      endpoint,
      model,
      imageUrlFormat: "object",
      useImageUrl: provider === "openrouter",
      maxTokensField: provider === "groq" || provider === "openrouter" ? "max_completion_tokens" : "max_tokens",
      maxTokens: provider === "openrouter" ? 4096 : undefined,
      reasoningEffort: provider === "groq" ? "none" : undefined,
      reasoning: provider === "openrouter" ? { effort: "low", exclude: true } : undefined,
    }),
  } satisfies VoucherVerifier;
}

export function getConfiguredVoucherVerifiers() {
  const primaryProvider = normalizeProvider(process.env.AI_PRIMARY_PROVIDER || "gemini");
  const secondaryProvider = normalizeProvider(process.env.AI_SECONDARY_PROVIDER);
  return {
    primary: primaryProvider ? createConfiguredVerifier(primaryProvider, "primary") : null,
    secondary: secondaryProvider ? createConfiguredVerifier(secondaryProvider, "secondary") : null,
  };
}

export function getConfiguredVoucherBenchmarkVerifiers() {
  const verifiers = VOUCHER_BENCHMARK_PROVIDERS
    .map((provider) => createConfiguredVerifier(provider, provider === "gemini" ? "primary" : "secondary"))
    .filter((verifier): verifier is VoucherVerifier => verifier !== null);
  const secondaryGemini = createConfiguredVerifier("gemini", "secondary");
  const primaryGemini = verifiers.find((verifier) => verifier.provider === "gemini");

  if (secondaryGemini && secondaryGemini.model !== primaryGemini?.model) {
    verifiers.push(secondaryGemini);
  }

  return verifiers;
}

function normalizeDate(value: string | null) {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsedDate = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === value
      ? value
      : null;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value;
  const year = part("year");
  const month = part("month");
  const day = part("day");
  return year && month && day ? `${year}-${month}-${day}` : null;
}

function amountsMatch(left: number | null, right: number | null) {
  if (left === null || right === null) return left === right;
  return Math.abs(left - right) < 0.01;
}

export function criticalVoucherFieldsMatch(left: VoucherVerification, right: VoucherVerification) {
  return left.isVoucher === right.isVoucher
    && amountsMatch(left.amount, right.amount)
    && normalizeVoucherCurrency(left.currency) === normalizeVoucherCurrency(right.currency)
    && normalizeOperationNumber(left.operationNumber) === normalizeOperationNumber(right.operationNumber)
    && normalizeDate(left.operationDate) === normalizeDate(right.operationDate);
}

function mergeAgreedVerification(primary: VoucherVerification, secondary: VoucherVerification): VoucherVerification {
  return {
    ...primary,
    confidence: Math.min(primary.confidence, secondary.confidence),
  };
}

function errorCode(error: unknown): VoucherVerificationAttempt["error"] {
  if (error instanceof Error && error.message === "AI_PROVIDER_EMPTY_RESPONSE") return "empty_response";
  if (error instanceof Error && error.message.includes("JSON")) return "invalid_output";
  return "provider_error";
}

function diagnosticCode(error: unknown): VoucherVerificationAttempt["diagnostic"] {
  if (error instanceof Error) {
    const errorRecord = error as Error & { status?: unknown; statusCode?: unknown; code?: unknown };
    const explicitStatus = [errorRecord.status, errorRecord.statusCode, errorRecord.code]
      .find((value) => typeof value === "number" && value >= 400 && value <= 599);
    const messageStatus = error.message.match(/(?:http(?:\s+status)?|status|statusCode|code)[^0-9]{0,8}(\d{3})/i)?.[1];
    const httpStatus = String(explicitStatus ?? error.message.match(/^AI_PROVIDER_HTTP_(\d{3})$/)?.[1] ?? messageStatus ?? "");
    if (httpStatus && ["400", "401", "403", "404", "408", "409", "413", "429", "500", "502", "503", "504"].includes(httpStatus)) {
      return `http_${httpStatus}` as VoucherVerificationAttempt["diagnostic"];
    }
    if (error.message === "AI_PROVIDER_TIMEOUT") return "timeout";
    if (error.message === "AI_PROVIDER_NETWORK_ERROR") return "network_error";
    if (error.message === "AI_PROVIDER_EMPTY_RESPONSE") return "empty_response";
    if (error.message.includes("JSON")) return "invalid_output";
  }
  return "provider_error";
}

async function runVerifier(
  verifier: VoucherVerifier,
  input: VoucherInput,
  pass: number,
  attempts: VoucherVerificationAttempt[],
) {
  try {
    const verification = await verifier.verify(input);
    attempts.push({ provider: verifier.provider, model: verifier.model, pass, ok: true, verification });
    return verification;
  } catch (error) {
    attempts.push({
      provider: verifier.provider,
      model: verifier.model,
      pass,
      ok: false,
      error: errorCode(error),
      diagnostic: diagnosticCode(error),
    });
    return null;
  }
}

export type VoucherBenchmarkResult = {
  attempts: VoucherVerificationAttempt[];
  configuredProviders: VoucherProvider[];
  missingProviders: VoucherProvider[];
};

/**
 * Development-only comparison helper. It deliberately does not participate
 * in payment decisions; production uses verifyVoucherWithConsensus().
 */
export async function benchmarkVoucherProviders(
  input: VoucherInput,
  configured = getConfiguredVoucherBenchmarkVerifiers(),
): Promise<VoucherBenchmarkResult> {
  const attempts: VoucherVerificationAttempt[] = [];
  await Promise.all(configured.map((verifier) => runVerifier(verifier, input, 1, attempts)));

  const order = new Map(VOUCHER_BENCHMARK_PROVIDERS.map((provider, index) => [provider, index]));
  attempts.sort((left, right) => (order.get(left.provider) ?? Number.MAX_SAFE_INTEGER) - (order.get(right.provider) ?? Number.MAX_SAFE_INTEGER));
  const configuredProviders = configured.map((verifier) => verifier.provider);

  return {
    attempts,
    configuredProviders,
    missingProviders: VOUCHER_BENCHMARK_PROVIDERS.filter((provider) => !configuredProviders.includes(provider)),
  };
}

export async function verifyVoucherWithConsensus(
  input: VoucherInput,
  configured = getConfiguredVoucherVerifiers(),
): Promise<VoucherConsensusResult> {
  const attempts: VoucherVerificationAttempt[] = [];
  const { primary, secondary } = configured;

  if (!primary) {
    return {
      status: "unavailable",
      verification: null,
      autoApprovalEligible: false,
      reason: "El proveedor primario de validación no está configurado.",
      attempts,
    };
  }

  if (!secondary) {
    const verification = await runVerifier(primary, input, 1, attempts);
    return verification
      ? {
          status: "needs_review",
          verification,
          autoApprovalEligible: false,
          reason: "Falta un segundo proveedor configurado; el comprobante requiere revisión.",
          attempts,
        }
      : {
          status: "unavailable",
          verification: null,
          autoApprovalEligible: false,
          reason: "La validación automática no estuvo disponible.",
          attempts,
        };
  }

  const firstPass = await Promise.all([
    runVerifier(primary, input, 1, attempts),
    runVerifier(secondary, input, 1, attempts),
  ]);
  const [primaryFirst, secondaryFirst] = firstPass;

  if (primaryFirst && secondaryFirst && criticalVoucherFieldsMatch(primaryFirst, secondaryFirst)) {
    return {
      status: "agreed",
      verification: mergeAgreedVerification(primaryFirst, secondaryFirst),
      autoApprovalEligible: true,
      reason: "Los dos verificadores coincidieron en los campos críticos.",
      attempts,
    };
  }

  if (!primaryFirst && !secondaryFirst) {
    return {
      status: "unavailable",
      verification: null,
      autoApprovalEligible: false,
      reason: "Los dos verificadores no estuvieron disponibles.",
      attempts,
    };
  }

  if (!primaryFirst || !secondaryFirst) {
    const failedVerifier = primaryFirst ? secondary : primary;
    const retry = await runVerifier(failedVerifier, input, 2, attempts);
    const recoveredPrimary = primaryFirst ?? (failedVerifier === primary ? retry : null);
    const recoveredSecondary = secondaryFirst ?? (failedVerifier === secondary ? retry : null);
    if (recoveredPrimary && recoveredSecondary && criticalVoucherFieldsMatch(recoveredPrimary, recoveredSecondary)) {
      return {
        status: "agreed",
        verification: mergeAgreedVerification(recoveredPrimary, recoveredSecondary),
        autoApprovalEligible: true,
        reason: "Los verificadores coincidieron después de reintentar el proveedor que falló.",
        attempts,
      };
    }
    return {
      status: "needs_review",
      verification: recoveredPrimary ?? recoveredSecondary,
      autoApprovalEligible: false,
      reason: "Un proveedor no pudo confirmar el comprobante; requiere revisión.",
      attempts,
    };
  }

  const secondPass = await Promise.all([
    runVerifier(primary, input, 2, attempts),
    runVerifier(secondary, input, 2, attempts),
  ]);
  const [primarySecond, secondarySecond] = secondPass;
  if (primarySecond && secondarySecond && criticalVoucherFieldsMatch(primarySecond, secondarySecond)) {
    return {
      status: "agreed",
      verification: mergeAgreedVerification(primarySecond, secondarySecond),
      autoApprovalEligible: true,
      reason: "Los verificadores coincidieron en la segunda evaluación.",
      attempts,
    };
  }

  return {
    status: "needs_review",
    verification: primarySecond ?? secondarySecond ?? primaryFirst,
    autoApprovalEligible: false,
    reason: "Los verificadores no coincidieron en los campos críticos; requiere revisión manual.",
    attempts,
  };
}
