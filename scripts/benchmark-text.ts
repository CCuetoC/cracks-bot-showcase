import { config } from "dotenv";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { getGeminiApiKey, getGeminiPrimaryModel, getGeminiSecondaryApiKey, getGeminiSecondaryModel, isConfigured } from "@/lib/config/env";

config({ path: ".env.local" });
config();

type TextProvider = "gemini" | "groq" | "openrouter";
type GeminiRole = "primary" | "secondary";

type TextCandidate = {
  provider: TextProvider;
  model: string;
  apiKey: string;
};

type TextAttempt = {
  provider: TextProvider;
  model: string;
  ok: boolean;
  json: boolean;
  diagnostic: string | null;
  responsePreview: string | null;
};

const DEFAULT_MODELS: Record<Exclude<TextProvider, "gemini">, string> = {
  groq: "qwen/qwen3.8-27b",
  openrouter: "meta/muse-spark-1.3",
};

const PROVIDER_ORDER: TextProvider[] = ["gemini", "groq", "openrouter"];
const GEMINI_THINKING_MODELS = new Set(["gemini-3.8-flash"]);
const TEXT_PROMPT = `Responde únicamente con JSON válido y sin markdown usando esta forma exacta:
{"ok":true,"reply":"texto breve"}

Escribe en reply exactamente: TEXTO_OK.`;

function configuredModel(provider: TextProvider, role: "primary" | "secondary") {
  if (provider === "gemini") return role === "secondary" ? getGeminiSecondaryModel() : getGeminiPrimaryModel();
  return process.env[`${provider.toUpperCase()}_MODEL`]?.trim() || DEFAULT_MODELS[provider];
}

function configuredKey(provider: TextProvider, role: "primary" | "secondary") {
  if (provider === "gemini") return role === "secondary" ? getGeminiSecondaryApiKey() : getGeminiApiKey();
  return process.env[`${provider.toUpperCase()}_API_KEY`];
}

function configuredCandidates(skipProviders: Set<TextProvider>, geminiRole?: GeminiRole) {
  const candidates: TextCandidate[] = [];
  const includePrimary = !geminiRole || geminiRole === "primary";
  const includeSecondary = !geminiRole || geminiRole === "secondary";
  const primaryGeminiModel = configuredModel("gemini", "primary");
  const primaryGeminiKey = configuredKey("gemini", "primary");
  if (includePrimary && isConfigured(primaryGeminiKey) && !skipProviders.has("gemini")) {
    candidates.push({ provider: "gemini", model: primaryGeminiModel, apiKey: primaryGeminiKey });
  }

  for (const provider of PROVIDER_ORDER.filter((value) => value !== "gemini")) {
    const apiKey = configuredKey(provider, "secondary");
    if (isConfigured(apiKey) && !skipProviders.has(provider)) {
      candidates.push({ provider, model: configuredModel(provider, "secondary"), apiKey });
    }
  }

  const secondaryGeminiModel = configuredModel("gemini", "secondary");
  const secondaryGeminiKey = configuredKey("gemini", "secondary");
  if (
    includeSecondary
    &&
    isConfigured(secondaryGeminiKey)
    && !skipProviders.has("gemini")
    && secondaryGeminiModel !== primaryGeminiModel
  ) {
    candidates.push({ provider: "gemini", model: secondaryGeminiModel, apiKey: secondaryGeminiKey });
  }

  return candidates.sort((left, right) => {
    const leftOrder = PROVIDER_ORDER.indexOf(left.provider);
    const rightOrder = PROVIDER_ORDER.indexOf(right.provider);
    if (leftOrder !== rightOrder) return leftOrder - rightOrder;
    return left.model.localeCompare(right.model);
  });
}

function preview(value: string | null) {
  if (!value) return null;
  return value.replace(/\s+/g, " ").trim().slice(0, 160) || null;
}

function parseJson(value: string) {
  const cleaned = value.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  try {
    JSON.parse(cleaned);
    return true;
  } catch {
    return false;
  }
}

function contentToText(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return null;
  const parts = value.map((part) => {
    if (typeof part === "string") return part;
    if (typeof part === "object" && part !== null && typeof (part as { text?: unknown }).text === "string") {
      return (part as { text: string }).text;
    }
    return "";
  });
  const text = parts.join("").trim();
  return text || null;
}

function diagnostic(error: unknown) {
  if (error instanceof Error && error.name === "AbortError") return "timeout";
  const message = error instanceof Error ? error.message : "";
  const status = message.match(/AI_PROVIDER_HTTP_(\d{3})/)?.[1] ?? message.match(/\b([1-5]\d{2})\b/)?.[1];
  if (status) return `http_${status}`;
  if (/fetch failed|network|ECONN|ENOTFOUND/i.test(message)) return "network_error";
  return "provider_error";
}

async function fetchTextCompletion(candidate: TextCandidate, prompt: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  const isGroq = candidate.provider === "groq";
  const isOpenRouter = candidate.provider === "openrouter";
  const endpoint = candidate.provider === "groq"
    ? "https://api.groq.com/openai/v1/chat/completions"
    : process.env.OPENROUTER_API_URL || "https://openrouter.ai/api/v1";
  const normalizedEndpoint = endpoint.replace(/\/+$/, "");
  const url = normalizedEndpoint.endsWith("/chat/completions") ? normalizedEndpoint : `${normalizedEndpoint}/chat/completions`;

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${candidate.apiKey}`,
      },
      body: JSON.stringify({
        model: candidate.model,
        temperature: 0,
        ...(isGroq
          ? { max_completion_tokens: 256, reasoning_effort: "none" }
          : isOpenRouter
            ? { max_completion_tokens: 1200, reasoning: { effort: "low", exclude: true } }
            : { max_tokens: 256 }),
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: prompt }],
      }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`AI_PROVIDER_HTTP_${response.status}`);
    const payload = await response.json() as { choices?: Array<{ message?: { content?: unknown } }> };
    const content = payload.choices?.[0]?.message?.content;
    const text = contentToText(content);
    return { text, json: Boolean(text && parseJson(text)) };
  } finally {
    clearTimeout(timeout);
  }
}

async function runCandidate(candidate: TextCandidate, prompt: string): Promise<TextAttempt> {
  try {
    if (candidate.provider === "gemini") {
      const ai = new GoogleGenAI({ apiKey: candidate.apiKey });
      const response = await ai.models.generateContent({
        model: candidate.model,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          ...(GEMINI_THINKING_MODELS.has(candidate.model) ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
        },
      });
      const text = response.text ?? null;
      return { provider: candidate.provider, model: candidate.model, ok: Boolean(text), json: Boolean(text && parseJson(text)), diagnostic: null, responsePreview: preview(text) };
    }

    const result = await fetchTextCompletion(candidate, prompt);
    return { provider: candidate.provider, model: candidate.model, ok: Boolean(result.text), json: result.json, diagnostic: result.text ? null : "empty_response", responsePreview: preview(result.text) };
  } catch (error) {
    return { provider: candidate.provider, model: candidate.model, ok: false, json: false, diagnostic: diagnostic(error), responsePreview: null };
  }
}

async function main() {
  const args = process.argv.slice(2);
  const skipProviders = new Set<TextProvider>();
  if (args.includes("--skip-openrouter")) skipProviders.add("openrouter");
  const onlyProvider = args.find((arg): arg is `--only=${TextProvider}` => arg.startsWith("--only="))?.slice("--only=".length) as TextProvider | undefined;
  const geminiRoleValue = args.find((arg) => arg.startsWith("--gemini-role="))?.slice("--gemini-role=".length).trim();
  const geminiRole = geminiRoleValue === "primary" || geminiRoleValue === "secondary" ? geminiRoleValue : undefined;
  const modelOverride = args.find((arg) => arg.startsWith("--model="))?.slice("--model=".length).trim();
  const prompt = args.filter((arg) => arg !== "--skip-openrouter" && !arg.startsWith("--only=") && !arg.startsWith("--gemini-role=") && !arg.startsWith("--model=")).join(" ").trim() || TEXT_PROMPT;
  const candidates = configuredCandidates(skipProviders, geminiRole)
    .filter((candidate) => !onlyProvider || candidate.provider === onlyProvider)
    .map((candidate) => modelOverride ? { ...candidate, model: modelOverride } : candidate);
  const attempts = await Promise.all(candidates.map((candidate) => runCandidate(candidate, prompt)));

  console.log(JSON.stringify({
    input: { mode: "text-only", prompt },
    candidateCount: candidates.length,
    attempts,
  }, null, 2));
}

main().catch(() => {
  console.error("No se pudo ejecutar el benchmark de texto.");
  process.exitCode = 1;
});
