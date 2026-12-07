import assert from "node:assert/strict";
import test from "node:test";
import { getGeminiVerificationConfig, type VoucherInput, type VoucherVerification } from "@/lib/ai/verify-voucher";
import { getGeminiApiKey, getGeminiPrimaryModel, getGeminiSecondaryApiKey, getGeminiSecondaryModel } from "@/lib/config/env";
import {
  benchmarkVoucherProviders,
  criticalVoucherFieldsMatch,
  getConfiguredVoucherVerifiers,
  verifyVoucherWithConsensus,
  type VoucherProvider,
  type VoucherVerifier,
} from "@/lib/ai/consensus";

const input: VoucherInput = {
  imageBase64: "dGVzdA==",
  mimeType: "image/png",
  declaredAmount: 180,
  paymentMethod: "yape",
};

function verification(overrides: Partial<VoucherVerification> = {}): VoucherVerification {
  return {
    isVoucher: true,
    amount: 180,
    currency: "PEN",
    operationNumber: "OP-123",
    operationDate: "2026-09-15T10:00:00-05:00",
    recipient: "Academia",
    sender: "Familia",
    confidence: 0.95,
    reason: "Comprobante legible.",
    ...overrides,
  };
}

function fakeVerifier(provider: VoucherProvider, responses: Array<VoucherVerification | Error>): VoucherVerifier {
  let calls = 0;
  return {
    provider,
    model: `${provider}-test-model`,
    verify: async () => {
      const response = responses[Math.min(calls++, responses.length - 1)];
      if (response instanceof Error) throw response;
      return response;
    },
  };
}

function withEnvironment(values: Record<string, string | undefined>) {
  const previous = new Map<string, string | undefined>();
  for (const [key, value] of Object.entries(values)) {
    previous.set(key, process.env[key]);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return () => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

function mockJsonFetch(payload: unknown) {
  const previousFetch = globalThis.fetch;
  let request: { url: string; init?: RequestInit } | undefined;
  globalThis.fetch = (async (input, init) => {
    request = { url: String(input), init };
    return {
      ok: true,
      status: 200,
      json: async () => payload,
    } as Response;
  }) as typeof fetch;
  return {
    getRequest: () => request,
    restore: () => {
      globalThis.fetch = previousFetch;
    },
  };
}

function mockJsonFetchSequence(responses: Array<{ status: number; payload?: unknown; headers?: HeadersInit }>) {
  const previousFetch = globalThis.fetch;
  let calls = 0;
  let request: { url: string; init?: RequestInit } | undefined;
  globalThis.fetch = (async (input, init) => {
    request = { url: String(input), init };
    const response = responses[Math.min(calls++, responses.length - 1)];
    return {
      ok: response.status >= 200 && response.status < 300,
      status: response.status,
      headers: new Headers(response.headers),
      json: async () => response.payload,
    } as Response;
  }) as typeof fetch;
  return {
    getRequest: () => request,
    getCallCount: () => calls,
    restore: () => {
      globalThis.fetch = previousFetch;
    },
  };
}

test("compara campos críticos normalizados, no el texto libre", () => {
  assert.equal(
    criticalVoucherFieldsMatch(
      verification({ operationNumber: " op-123 " }),
      verification({ operationNumber: "OP 123", operationDate: "2026-09-15" }),
    ),
    true,
  );
  assert.equal(criticalVoucherFieldsMatch(verification({ currency: " pen " }), verification({ currency: "PEN" })), true);
  assert.equal(criticalVoucherFieldsMatch(verification(), verification({ amount: 181 })), false);
});

test("compara fechas-calendario literalmente y timestamps por el día local de Lima", () => {
  assert.equal(
    criticalVoucherFieldsMatch(
      verification({ operationDate: "2026-09-30" }),
      verification({ operationDate: "2026-10-01T04:30:00.000Z" }),
    ),
    true,
  );
  assert.equal(
    criticalVoucherFieldsMatch(
      verification({ operationDate: "2026-09-30" }),
      verification({ operationDate: "2026-09-30T04:30:00.000Z" }),
    ),
    false,
  );
  assert.equal(
    criticalVoucherFieldsMatch(
      verification({ operationDate: "2026-02-31" }),
      verification({ operationDate: "2026-03-03T12:00:00-05:00" }),
    ),
    false,
  );
});

test("permite separar las claves y modelos primario/secundario de Gemini", () => {
  const restoreEnvironment = withEnvironment({
    GEMINI_API_KEY: "gemini-35-test-key",
    GEMINI_SECONDARY_API_KEY: "gemini-38-test-key",
    GEMINI_PRIMARY_MODEL: "gemini-3.5-flash-lite",
    GEMINI_SECONDARY_MODEL: "gemini-3.6-flash",
    GEMINI_MODEL: undefined,
    AI_API_KEY: undefined,
    AI_SECONDARY_API_KEY: undefined,
  });

  try {
    assert.equal(getGeminiApiKey(), "gemini-35-test-key");
    assert.equal(getGeminiSecondaryApiKey(), "gemini-38-test-key");
    assert.equal(getGeminiPrimaryModel(), "gemini-3.5-flash-lite");
    assert.equal(getGeminiSecondaryModel(), "gemini-3.6-flash");
  } finally {
    restoreEnvironment();
  }
});

test("usa JSON estructurado y thinking bajo para Gemini 3.8", () => {
  const primary = getGeminiVerificationConfig("gemini-3.5-flash-lite");
  const secondary = getGeminiVerificationConfig("gemini-3.8-flash");

  assert.equal(primary.responseMimeType, "application/json");
  assert.equal(primary.thinkingConfig, undefined);
  assert.equal(secondary.thinkingConfig?.thinkingLevel, "LOW");
  assert.equal((secondary.responseSchema as { properties: { amount: { nullable?: boolean } } }).properties.amount.nullable, true);
});

test("envía la imagen y reasoning compatibles con OpenRouter y parsea su respuesta", async () => {
  const restoreEnvironment = withEnvironment({
    AI_PRIMARY_PROVIDER: "gemini",
    GEMINI_API_KEY: "gemini-test-key",
    AI_SECONDARY_PROVIDER: "openrouter",
    OPENROUTER_API_KEY: "openrouter-test-key",
    OPENROUTER_MODEL: "meta/muse-spark-1.3",
    OPENROUTER_API_URL: "https://openrouter.ai/api/v1",
  });
  const fetchMock = mockJsonFetch({
    choices: [{ message: { content: JSON.stringify(verification()) } }],
  });

  try {
    const verifier = getConfiguredVoucherVerifiers().secondary;
    assert.ok(verifier);
    const result = await verifier.verify({ ...input, imageUrl: "https://storage.example.test/signed-voucher.png" });
    assert.equal(result.operationNumber, "OP-123");

    const request = fetchMock.getRequest();
    assert.ok(request);
    assert.equal(request.url, "https://openrouter.ai/api/v1/chat/completions");
    assert.equal(request.init?.headers && new Headers(request.init.headers).get("Authorization"), "Bearer openrouter-test-key");
    const body = JSON.parse(String(request.init?.body));
    assert.equal(body.model, "meta/muse-spark-1.3");
    assert.equal(body.max_completion_tokens, 4096);
    assert.equal(body.max_tokens, undefined);
    assert.deepEqual(body.reasoning, { effort: "low", exclude: true });
    assert.deepEqual(body.messages[0].content[0], {
      type: "image_url",
      image_url: { url: "https://storage.example.test/signed-voucher.png" },
    });
  } finally {
    fetchMock.restore();
    restoreEnvironment();
  }
});

test("usa max_completion_tokens para Groq/Qwen", async () => {
  const restoreEnvironment = withEnvironment({
    AI_PRIMARY_PROVIDER: "groq",
    GROQ_API_KEY: "groq-test-key",
    GROQ_MODEL: "qwen/qwen3.8-27b",
  });
  const fetchMock = mockJsonFetch({
    choices: [{ message: { content: JSON.stringify(verification()) } }],
  });

  try {
    const verifier = getConfiguredVoucherVerifiers().primary;
    assert.ok(verifier);
    await verifier.verify(input);

    const request = fetchMock.getRequest();
    assert.ok(request);
    assert.equal(request.url, "https://api.groq.com/openai/v1/chat/completions");
    const body = JSON.parse(String(request.init?.body));
    assert.equal(body.model, "qwen/qwen3.8-27b");
    assert.equal(body.max_completion_tokens, 1000);
    assert.equal(body.max_tokens, undefined);
    assert.equal(body.reasoning_effort, "none");
  } finally {
    fetchMock.restore();
    restoreEnvironment();
  }
});

test("reintenta una vez los errores 5xx transitorios", async () => {
  const restoreEnvironment = withEnvironment({
    AI_PRIMARY_PROVIDER: "groq",
    GROQ_API_KEY: "groq-test-key",
    GROQ_MODEL: "qwen/qwen3.8-27b",
  });
  const fetchMock = mockJsonFetchSequence([
    { status: 503 },
    { status: 200, payload: { choices: [{ message: { content: JSON.stringify(verification()) } }] } },
  ]);

  try {
    const verifier = getConfiguredVoucherVerifiers().primary;
    assert.ok(verifier);
    const result = await verifier.verify(input);
    assert.equal(result.operationNumber, "OP-123");
    assert.equal(fetchMock.getCallCount(), 2);
  } finally {
    fetchMock.restore();
    restoreEnvironment();
  }
});

test("no reintenta un 429 porque indica límite de cuota o frecuencia", async () => {
  const restoreEnvironment = withEnvironment({
    AI_PRIMARY_PROVIDER: "groq",
    GROQ_API_KEY: "groq-test-key",
    GROQ_MODEL: "qwen/qwen3.8-27b",
  });
  const fetchMock = mockJsonFetchSequence([
    { status: 429 },
    { status: 200, payload: { choices: [{ message: { content: JSON.stringify(verification()) } }] } },
  ]);

  try {
    const verifier = getConfiguredVoucherVerifiers().primary;
    assert.ok(verifier);
    await assert.rejects(verifier.verify(input), /AI_PROVIDER_HTTP_429/);
    assert.equal(fetchMock.getCallCount(), 1);
  } finally {
    fetchMock.restore();
    restoreEnvironment();
  }
});

test("no reintenta errores de autenticación del proveedor", async () => {
  const restoreEnvironment = withEnvironment({
    AI_PRIMARY_PROVIDER: "groq",
    GROQ_API_KEY: "groq-test-key",
    GROQ_MODEL: "qwen/qwen3.8-27b",
  });
  const fetchMock = mockJsonFetchSequence([
    { status: 401 },
    { status: 200, payload: { choices: [{ message: { content: JSON.stringify(verification()) } }] } },
  ]);

  try {
    const verifier = getConfiguredVoucherVerifiers().primary;
    assert.ok(verifier);
    await assert.rejects(verifier.verify(input), /AI_PROVIDER_HTTP_401/);
    assert.equal(fetchMock.getCallCount(), 1);
  } finally {
    fetchMock.restore();
    restoreEnvironment();
  }
});

test("conserva como error una respuesta de IA sin JSON utilizable", async () => {
  const restoreEnvironment = withEnvironment({
    AI_PRIMARY_PROVIDER: "openrouter",
    OPENROUTER_API_KEY: "openrouter-test-key",
    OPENROUTER_MODEL: "meta/muse-spark-1.3",
    OPENROUTER_API_URL: "https://openrouter.ai/api/v1",
  });
  const fetchMock = mockJsonFetch({
    choices: [{ message: { content: "No puedo verificar este comprobante." } }],
  });

  try {
    const verifier = getConfiguredVoucherVerifiers().primary;
    assert.ok(verifier);
    await assert.rejects(verifier.verify(input));
    assert.ok(fetchMock.getRequest());
  } finally {
    fetchMock.restore();
    restoreEnvironment();
  }
});

test("honra un Retry-After corto una sola vez", async () => {
  const restoreEnvironment = withEnvironment({
    AI_PRIMARY_PROVIDER: "openrouter",
    OPENROUTER_API_KEY: "openrouter-test-key",
    OPENROUTER_MODEL: "meta/muse-spark-1.3",
    OPENROUTER_API_URL: "https://openrouter.ai/api/v1",
  });
  const fetchMock = mockJsonFetchSequence([
    { status: 429, headers: { "retry-after": "0" } },
    { status: 200, payload: { choices: [{ message: { content: JSON.stringify(verification()) } }] } },
  ]);

  try {
    const verifier = getConfiguredVoucherVerifiers().primary;
    assert.ok(verifier);
    const result = await verifier.verify(input);
    assert.equal(result.operationNumber, "OP-123");
    assert.equal(fetchMock.getCallCount(), 2);
  } finally {
    fetchMock.restore();
    restoreEnvironment();
  }
});

test("autoaplica solo después del acuerdo inicial de ambos proveedores", async () => {
  const result = await verifyVoucherWithConsensus(input, {
    primary: fakeVerifier("gemini", [verification({ confidence: 0.96 })]),
    secondary: fakeVerifier("openrouter", [verification({ confidence: 0.91, sender: "Otro texto" })]),
  });

  assert.equal(result.status, "agreed");
  assert.equal(result.autoApprovalEligible, true);
  assert.equal(result.verification?.confidence, 0.91);
  assert.equal(result.attempts.length, 2);
});

test("repite ambos cuando hay discrepancia y acepta solo si la segunda evaluación coincide", async () => {
  const result = await verifyVoucherWithConsensus(input, {
    primary: fakeVerifier("gemini", [verification(), verification({ confidence: 0.88 })]),
    secondary: fakeVerifier("groq", [verification({ amount: 200 }), verification({ confidence: 0.86 })]),
  });

  assert.equal(result.status, "agreed");
  assert.equal(result.autoApprovalEligible, true);
  assert.equal(result.attempts.length, 4);
  assert.equal(result.attempts.filter((attempt) => attempt.pass === 2).length, 2);
});

test("reintenta únicamente al proveedor que falló y exige acuerdo para autoaplicar", async () => {
  const result = await verifyVoucherWithConsensus(input, {
    primary: fakeVerifier("gemini", [verification()]),
    secondary: fakeVerifier("openrouter", [new Error("temporary provider failure"), verification({ confidence: 0.84 })]),
  });

  assert.equal(result.status, "agreed");
  assert.equal(result.autoApprovalEligible, true);
  assert.equal(result.attempts.length, 3);
  assert.deepEqual(result.attempts.map((attempt) => attempt.pass), [1, 1, 2]);
});

test("conserva el resultado como revisión cuando ambos proveedores fallan", async () => {
  const result = await verifyVoucherWithConsensus(input, {
    primary: fakeVerifier("gemini", [new Error("primary down")]),
    secondary: fakeVerifier("openrouter", [new Error("secondary down")]),
  });

  assert.equal(result.status, "unavailable");
  assert.equal(result.autoApprovalEligible, false);
  assert.equal(result.verification, null);
  assert.equal(result.attempts.length, 2);
});

test("sin proveedor secundario nunca habilita autoaplicación", async () => {
  const result = await verifyVoucherWithConsensus(input, {
    primary: fakeVerifier("gemini", [verification()]),
    secondary: null,
  });

  assert.equal(result.status, "needs_review");
  assert.equal(result.autoApprovalEligible, false);
  assert.ok(result.verification);
});

test("benchmark ejecuta el mismo input en las cuatro configuraciones activas sin habilitar pagos", async () => {
  const providers: VoucherProvider[] = ["gemini", "gemini", "groq", "openrouter"];
  const receivedInputs: VoucherInput[] = [];
  const configured = providers.map((provider) => ({
    provider,
    model: `${provider}-benchmark-model`,
    verify: async (received: VoucherInput) => {
      receivedInputs.push(received);
      return verification({ operationNumber: `${provider}-123` });
    },
  } satisfies VoucherVerifier));

  const result = await benchmarkVoucherProviders(input, configured);

  assert.equal(result.attempts.length, 4);
  assert.deepEqual(result.configuredProviders, providers);
  assert.deepEqual(result.missingProviders, []);
  assert.equal(result.attempts.every((attempt) => attempt.ok), true);
  assert.equal(receivedInputs.length, 4);
  assert.equal(receivedInputs.every((received) => received === input), true);
});
