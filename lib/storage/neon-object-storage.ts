import { createHash, randomUUID } from "node:crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getNeonStorageConfig, isConfigured } from "@/lib/config/env";

let client: S3Client | undefined;

function getClient() {
  const config = getNeonStorageConfig();
  if (!isConfigured(config.bucket) || !isConfigured(config.accessKeyId) || !isConfigured(config.secretAccessKey) || !isConfigured(config.endpoint)) {
    throw new Error("Neon Object Storage is not configured.");
  }
  if (!client) {
    client = new S3Client({
      region: config.region,
      endpoint: config.endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }
  return { client, bucket: config.bucket };
}

export function isObjectStorageConfigured() {
  const config = getNeonStorageConfig();
  return [config.bucket, config.accessKeyId, config.secretAccessKey, config.endpoint].every(isConfigured);
}

export async function uploadPrivateObject(input: {
  academyId: string;
  bytes: Buffer;
  mimeType: string;
  originalFilename?: string | null;
}) {
  const { client: s3, bucket } = getClient();
  const sha256 = createHash("sha256").update(input.bytes).digest("hex");
  const extension = input.mimeType.split("/")[1]?.replace("jpeg", "jpg") ?? "bin";
  const objectKey = `academies/${input.academyId}/vouchers/${new Date().toISOString().slice(0, 10)}/${randomUUID()}.${extension}`;

  await s3.send(new PutObjectCommand({
    Bucket: bucket,
    Key: objectKey,
    Body: input.bytes,
    ContentType: input.mimeType,
    Metadata: { sha256, originalFilename: input.originalFilename ?? "voucher" },
  }));

  return { objectKey, sha256, byteSize: input.bytes.byteLength };
}

export async function getPrivateObjectUrl(objectKey: string, expiresIn = 300) {
  const { client: s3, bucket } = getClient();
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: objectKey }), { expiresIn });
}

export async function deletePrivateObject(objectKey: string) {
  const { client: s3, bucket } = getClient();
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: objectKey }));
}
