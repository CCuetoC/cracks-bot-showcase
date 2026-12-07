import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { z } from "zod";
import { getGeminiApiKey, getGeminiPrimaryModel, isConfigured } from "@/lib/config/env";

export const voucherResultSchema = z.object({
  isVoucher: z.boolean(),
  amount: z.number().nullable(),
  currency: z.string().nullable(),
  operationNumber: z.string().nullable(),
  operationDate: z.string().nullable(),
  recipient: z.string().nullable(),
  sender: z.string().nullable(),
  confidence: z.number().min(0).max(1),
  reason: z.string(),
});

export type VoucherVerification = z.infer<typeof voucherResultSchema>;

export type VoucherInput = {
  imageBase64: string;
  mimeType: string;
  /** Optional private signed URL for providers that prefer remote image input. */
  imageUrl?: string;
  declaredAmount?: number;
  paymentMethod?: "yape" | "plin";
};

const geminiVoucherResponseSchema = {
  type: Type.OBJECT,
  properties: {
    isVoucher: { type: Type.BOOLEAN },
    amount: { type: Type.NUMBER, nullable: true },
    currency: { type: Type.STRING, nullable: true },
    operationNumber: { type: Type.STRING, nullable: true },
    operationDate: { type: Type.STRING, nullable: true },
    recipient: { type: Type.STRING, nullable: true },
    sender: { type: Type.STRING, nullable: true },
    confidence: { type: Type.NUMBER, minimum: 0, maximum: 1 },
    reason: { type: Type.STRING },
  },
  required: [
    "isVoucher",
    "amount",
    "currency",
    "operationNumber",
    "operationDate",
    "recipient",
    "sender",
    "confidence",
    "reason",
  ],
} as const;

const GEMINI_THINKING_MODELS = new Set(["gemini-3.8-flash"]);

/**
 * Gemini 3.8 supports low/medium/high thinking levels but does not support
 * the old sampling knobs. Voucher extraction is a bounded classification and
 * OCR task, so low thinking keeps latency and token usage predictable.
 */
export function getGeminiVerificationConfig(model: string) {
  return {
    responseMimeType: "application/json",
    responseSchema: geminiVoucherResponseSchema,
    ...(GEMINI_THINKING_MODELS.has(model) ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
  };
}

const TRANSIENT_GEMINI_STATUSES = new Set([408, 500, 502, 503, 504]);
const MAX_GEMINI_TRANSIENT_RETRIES = 1;
const GEMINI_RETRY_DELAY_MS = 500;

function getProviderStatus(error: unknown) {
  if (!(error instanceof Error)) return null;
  const errorRecord = error as Error & { status?: unknown; statusCode?: unknown; code?: unknown };
  const explicitStatus = [errorRecord.status, errorRecord.statusCode, errorRecord.code]
    .find((value) => typeof value === "number" && value >= 400 && value <= 599);
  if (typeof explicitStatus === "number") return explicitStatus;

  const messageStatus = error.message.match(/\b(408|429|500|502|503|504)\b/);
  return messageStatus ? Number(messageStatus[1]) : null;
}

function waitForGeminiRetry(attempt: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, GEMINI_RETRY_DELAY_MS * 2 ** (attempt - 1));
  });
}

async function generateGeminiContent(
  ai: GoogleGenAI,
  request: Parameters<GoogleGenAI["models"]["generateContent"]>[0],
) {
  let attempt = 0;

  while (true) {
    try {
      return await ai.models.generateContent(request);
    } catch (error) {
      const status = getProviderStatus(error);
      if (!status || !TRANSIENT_GEMINI_STATUSES.has(status) || attempt >= MAX_GEMINI_TRANSIENT_RETRIES) {
        throw error;
      }

      attempt += 1;
      await waitForGeminiRetry(attempt);
    }
  }
}

export function buildVoucherPrompt(input: VoucherInput) {
  return `Analiza este comprobante peruano de ${input.paymentMethod?.toUpperCase() ?? "YAPE O PLIN"}.

Extrae únicamente datos visibles y no inventes información. Devuelve SOLO un objeto JSON válido con esta forma exacta:
{
  "isVoucher": boolean,
  "amount": number | null,
  "currency": string | null,
  "operationNumber": string | null,
  "operationDate": string | null,
  "recipient": string | null,
  "sender": string | null,
  "confidence": number,
  "reason": string
}

Reglas:
- amount debe ser numérico, sin símbolo de moneda.
- operationDate debe estar en formato ISO si puede leerse.
- confidence debe estar entre 0 y 1.
- isVoucher es false si no es un comprobante de pago reconocible.
- reason debe ser una explicación breve en español.
- Monto declarado por el usuario: ${input.declaredAmount ?? "no indicado"} PEN.`;
}

export function cleanJsonResponse(value: string) {
  return value
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
}

export function parseVoucherVerification(value: string): VoucherVerification {
  const cleaned = cleanJsonResponse(value);

  try {
    return voucherResultSchema.parse(JSON.parse(cleaned));
  } catch (error) {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start < 0 || end <= start) throw error;
    return voucherResultSchema.parse(JSON.parse(cleaned.slice(start, end + 1)));
  }
}

export async function verifyVoucherWithGemini(
  input: VoucherInput,
  options?: { apiKey?: string; model?: string },
): Promise<VoucherVerification> {
  const apiKey = options?.apiKey ?? getGeminiApiKey();

  if (!isConfigured(apiKey)) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const ai = new GoogleGenAI({ apiKey });
  const model = options?.model ?? getGeminiPrimaryModel();
  const response = await generateGeminiContent(ai, {
    model,
    contents: [
      {
        inlineData: {
          mimeType: input.mimeType,
          data: input.imageBase64,
        },
      },
      {
        text: buildVoucherPrompt(input),
      },
    ],
    config: getGeminiVerificationConfig(model),
  });

  const rawText = response.text;
  if (!rawText) {
    throw new Error("Gemini returned an empty response.");
  }

  return parseVoucherVerification(rawText);
}

/**
 * Backwards-compatible single-provider entry point.
 * New payment submissions should use verifyVoucherWithConsensus().
 */
export async function verifyVoucher(input: VoucherInput): Promise<VoucherVerification> {
  return verifyVoucherWithGemini(input);
}
