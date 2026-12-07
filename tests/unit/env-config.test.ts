import assert from "node:assert/strict";
import test from "node:test";
import { getNeonStorageConfig } from "@/lib/config/env";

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

test("normaliza espacios y saltos de línea en la configuración de Neon Object Storage", () => {
  const restore = withEnvironment({
    NEON_STORAGE_BUCKET: "  cracks-vouchers\r\n",
    AWS_ACCESS_KEY_ID: "  access-key-id\n",
    AWS_SECRET_ACCESS_KEY: "secret-access-key\r\n",
    AWS_ENDPOINT_URL_S3: " https://storage.example.com/ \n",
    AWS_REGION: " us-east-2\r\n",
  });

  try {
    assert.deepEqual(getNeonStorageConfig(), {
      bucket: "cracks-vouchers",
      accessKeyId: "access-key-id",
      secretAccessKey: "secret-access-key",
      endpoint: "https://storage.example.com/",
      region: "us-east-2",
    });
  } finally {
    restore();
  }
});

test("usa la región por defecto si AWS_REGION está vacío o solo contiene espacios", () => {
  const restore = withEnvironment({ AWS_REGION: " \r\n " });

  try {
    assert.equal(getNeonStorageConfig().region, "us-east-2");
  } finally {
    restore();
  }
});
