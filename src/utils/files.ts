import type { AxiosHeaders } from "axios";
import type { RequestOptions } from "../types/config.js";
import type { FileEnvelope } from "../types/result.js";

export const FILE_RESPONSE: unique symbol = Symbol.for("npmsevdesk.file-response") as never;

export type FileRequestOptions = RequestOptions & { readonly [FILE_RESPONSE]?: true };

export function fileRequestOptions(options?: RequestOptions): FileRequestOptions {
  return { ...options, [FILE_RESPONSE]: true };
}

export function parseFileResponse(data: unknown, headers: AxiosHeaders): unknown {
  if (typeof data === "string") return parseJson(data);
  if (!(data instanceof ArrayBuffer) && !ArrayBuffer.isView(data)) return data;
  const bytes =
    data instanceof ArrayBuffer
      ? new Uint8Array(data)
      : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  const disposition = headers.get("content-disposition");
  if (typeof disposition === "string" && /^\s*attachment\b/i.test(disposition)) {
    const filename = dispositionFilename(disposition);
    const mimetype = String(headers.get("content-type") ?? "").split(";")[0]?.trim();
    return {
      objects: {
        ...(filename ? { filename } : {}),
        ...(mimetype ? { mimetype } : {}),
        base64Encoded: true,
        content: encodeBase64(bytes)
      }
    };
  }
  return parseJson(new TextDecoder().decode(bytes));
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function dispositionFilename(disposition: string): string | undefined {
  const match = /;\s*filename\s*=\s*(?:"([^"]*)"|([^;]*))/i.exec(disposition);
  return (match?.[1] ?? match?.[2])?.trim();
}

export function normalizeFileEnvelope(value: unknown): FileEnvelope {
  const root = isRecord(value) && isRecord(value.objects) ? value.objects : value;
  if (!isRecord(root)) return { base64Encoded: false };
  const base64Marker = root.base64Encoded ?? root.base64encoded;
  return {
    ...(typeof root.filename === "string" ? { filename: root.filename } : {}),
    ...(typeof (root.mimeType ?? root.mimetype) === "string"
      ? { mimeType: String(root.mimeType ?? root.mimetype) }
      : {}),
    base64Encoded: base64Marker === true || base64Marker === "true",
    ...(typeof root.content === "string" || root.content === null ? { content: root.content } : {})
  };
}

function encodeBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
  }
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return globalThis.btoa(binary);
}

export function decodeBase64(content: string): Uint8Array {
  if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(content, "base64"));
  const binary = globalThis.atob(content);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export function fileEnvelopeBytes(value: unknown): Uint8Array {
  const envelope = normalizeFileEnvelope(value);
  if (envelope.content === undefined || envelope.content === null) {
    throw new TypeError("The sevdesk response does not contain file content.");
  }
  return envelope.base64Encoded
    ? decodeBase64(envelope.content)
    : new TextEncoder().encode(envelope.content);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
