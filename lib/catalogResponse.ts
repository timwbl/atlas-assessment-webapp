import { brotliCompress, constants, gzip } from "node:zlib";
import { promisify } from "node:util";

const compress = promisify(gzip);
const brotli = promisify(brotliCompress);

// Respect explicit preferences. For an equal quality the smaller representation
// wins. Old clients and private endpoints need no changes to their decoder.
function encoding(accept: string) {
  const weights = new Map<string, number>();
  for (const part of accept.toLowerCase().split(",")) {
    const [coding, weight] = part.trim().split(/\s*;\s*/);
    if (!coding) continue;
    const quality = weight === undefined ? 1 : Number(weight.replace(/^q\s*=\s*/, ""));
    weights.set(coding, quality > 0 && quality <= 1 ? quality : 0);
  }
  const br = weights.get("br") || 0;
  const gz = weights.get("gzip") || 0;
  if (Math.max(br, gz) === 0 || (weights.get("identity") || 0) > Math.max(br, gz)) return null;
  return br >= gz ? "br" : "gzip";
}

// next start streams these dynamic handlers uncompressed. Compress only
// catalog content, never credentials or reflected input. Keep the cache policy.
export async function catalogResponse(request: Request, value: unknown, cacheControl: string) {
  const headers = new Headers({
    "Cache-Control": cacheControl,
    "Content-Type": "application/json; charset=utf-8",
    Vary: "Accept-Encoding"
  });
  const json = JSON.stringify(value);
  const coding = encoding(request.headers.get("accept-encoding") || "");
  if (!coding || json.length < 1024) return new Response(json, { headers });
  const bytes = coding === "br"
    ? await brotli(json, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })
    : await compress(json);
  headers.set("Content-Encoding", coding);
  return new Response(new Uint8Array(bytes), { headers });
}
