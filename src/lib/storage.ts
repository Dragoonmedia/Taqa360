// تخزين صور الفواتير على Neon Object Storage (متوافق مع S3)
// الإعدادات من Environment Variables على Vercel (بتتحط يدوي، مش في الكود):
//   STORAGE_ENDPOINT   مثال: https://br-xxxx.storage.c-2.eu-central-1.aws.neon.tech
//   STORAGE_REGION     مثال: eu-central-1
//   STORAGE_BUCKET     اسم الـ bucket (private)
//   STORAGE_ACCESS_KEY_ID / STORAGE_SECRET_ACCESS_KEY
// ملحوظة: أسماء AWS_* محجوزة في Vercel فاستخدمنا أسماء خاصة.
import { AwsClient } from "aws4fetch";

/** الحد المجاني للـ Object Storage في Neon لكل مشروع */
export const STORAGE_FREE_BYTES = 5 * 1024 * 1024 * 1024;
/** بنوقف الرفع عند 90% عشان منعديش المجاني */
export const STORAGE_HARD_STOP = Math.floor(STORAGE_FREE_BYTES * 0.9);
export const MAX_FILE_BYTES = 1.5 * 1024 * 1024;
export const MAX_FILES_PER_ENTITY = 5;
export const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

function cfg() {
  const endpoint = (process.env.STORAGE_ENDPOINT || "").replace(/\/+$/, "");
  const region = process.env.STORAGE_REGION || "";
  const bucket = process.env.STORAGE_BUCKET || "";
  const accessKeyId = process.env.STORAGE_ACCESS_KEY_ID || "";
  const secretAccessKey = process.env.STORAGE_SECRET_ACCESS_KEY || "";
  return { endpoint, region, bucket, accessKeyId, secretAccessKey };
}

export function storageReady(): boolean {
  const c = cfg();
  return Boolean(c.endpoint && c.region && c.bucket && c.accessKeyId && c.secretAccessKey);
}

let client: AwsClient | null = null;
function aws() {
  const c = cfg();
  if (!client) {
    client = new AwsClient({
      accessKeyId: c.accessKeyId,
      secretAccessKey: c.secretAccessKey,
      region: c.region,
      service: "s3",
    });
  }
  return client;
}

function objectUrl(key: string) {
  const c = cfg();
  const path = key.split("/").map(encodeURIComponent).join("/");
  return `${c.endpoint}/${encodeURIComponent(c.bucket)}/${path}`;
}

export async function putObject(key: string, body: ArrayBuffer, contentType: string) {
  const res = await aws().fetch(objectUrl(key), {
    method: "PUT",
    body,
    headers: { "Content-Type": contentType },
  });
  if (!res.ok) throw new Error(`storage put failed: ${res.status} ${await res.text().catch(() => "")}`);
}

export async function deleteObject(key: string) {
  const res = await aws().fetch(objectUrl(key), { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(`storage delete failed: ${res.status}`);
}

/** لينك مؤقت (5 دقايق) لعرض الملف — بيتعمل بعد التأكد من صلاحية المستخدم */
export async function presignGet(key: string, seconds = 300): Promise<string> {
  const url = new URL(objectUrl(key));
  url.searchParams.set("X-Amz-Expires", String(seconds));
  const signed = await aws().sign(url.toString(), { method: "GET", aws: { signQuery: true } });
  return signed.url;
}
