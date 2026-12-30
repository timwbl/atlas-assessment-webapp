import { getStore } from "@netlify/blobs";
import { createHash } from "node:crypto";
import type { Assessment } from "../types";
import type { Manifest, SetState } from "./model";
import { effective, identity, family } from "./model";
import { isEkpPractice } from "../ekpAltfragen";
import { j3Hashes, j3Introductions } from "../assessmentFiles";
import { indexedBase } from "../assessmentIndex";
// Only this server module accesses the private revision store. No browser key or public file writes.
export const fixture = () =>
  !process.env.NETLIFY &&
  process.env.ATLAS_EDITORIAL_FIXTURE === "local-only" &&
  process.env.NEXT_PUBLIC_SUPABASE_URL === "http://127.0.0.1:47961" &&
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY === "local-fixture";
export const enabled = () => fixture() || process.env.ATLAS_EDITORIAL === "1";
export const digest = (data: unknown) =>
  createHash("sha256").update(JSON.stringify(data)).digest("hex").slice(0, 32);
export function empty(): Manifest {
  return { sets: {}, reviews: {}, resolved: {}, rules: {}, ruleLog: [], ruleRevision: 0 };
}
export class Failure extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function conflict(): never {
  throw new Failure(
    "Konflikt. Der Serverstand hat sich geändert. Bitte zuerst die Fassungen vergleichen.",
    409,
  );
}
export function store(name = "atlas-editorial") {
  if (!fixture())
    return getStore({
      name,
      region: "eu-central-1",
      consistency: "strong",
      async fetch(input, init) {
        // Drain control responses before the SDK cancels a missing-key body in Next.
        const response = await fetch(input, { ...init, cache: "no-store", signal: AbortSignal.timeout(8000) });
        if (response.status === 304) return response;
        if (response.body && (response.status !== 200 || init?.method?.toUpperCase() === "PUT")) {
          return new Response(await response.arrayBuffer(), {
            status: response.status,
            headers: response.headers,
          });
        }
        return response;
      },
    });
  async function request(method: string, key: string, body?: unknown) {
    const response = await fetch("http://127.0.0.1:47961/test/" + name + "/" + encodeURIComponent(key), {
      method,
      cache: "no-store",
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new Error("Testquelle fehlt");
    return response.json();
  }
  return {
    get: (key: string, options?: unknown) => {
      void options;
      return request("GET", key).then((x) => x?.data ?? null);
    },
    getWithMetadata: (key: string, options?: unknown) => {
      void options;
      return request("GET", key);
    },
    list: () => request("GET", ""),
    setJSON: (key: string, data: unknown, options?: unknown) => request("POST", key, { data, options }),
  };
}
export async function readManifest() {
  if (!enabled()) return { data: empty(), etag: "" };
  const result = await store().getWithMetadata("active", { type: "json" });
  if (result && !result.etag) throw new Failure("Versionskennung fehlt.", 503);
  return { data: (result?.data ?? empty()) as Manifest, etag: result?.etag || "" };
}
export async function commit(data: Manifest, etag: string) {
  if (!enabled()) throw new Failure("Redaktionsspeicher ist nicht eingerichtet.", 503);
  // Keep version references for old attempts, retire names and free text from the audit trail.
  const cutoff = Date.now() - 90 * 86400000;
  for (const entry of [
    ...data.ruleLog,
    ...Object.values(data.resolved),
    ...Object.values(data.sets).flatMap((state) => state.history),
  ]) {
    if (Date.parse(entry.at) < cutoff) {
      entry.actor = "Archiv";
      entry.reason = "Aufbewahrungsfrist abgelaufen";
    }
  }
  const result = await store().setJSON("active", data, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
  if (!result.modified) conflict();
}
export async function putVersion(a: Assessment) {
  const key = digest(a);
  await store().setJSON("v/" + key, a, { onlyIfNew: true });
  await version(key, a.id);
  return key;
}
export async function version(key: string, id: string): Promise<Assessment> {
  if (!/^[0-9a-f]{32}$/.test(key)) throw new Failure("Ungültige Fassung.");
  const data = (await store().get("v/" + key, { type: "json" })) as Assessment;
  if (!data || data.id !== id || digest(data) !== key)
    throw new Failure("Gespeicherte Fassung ist unvollständig.", 503);
  return data;
}
export function liveKey(state?: SetState, now = Date.now()) {
  const plan = state?.pending;
  return plan && Date.parse(plan.start) <= now && Date.parse(plan.end) > now ? plan.version : state?.published;
}

// The public EKP exercise is a large, immutable, digest-checked revision.
// Reuse only that revision on a warm server. The manifest, publication window,
// pauses, hidden state and quiz rules are always resolved for this request.
let publicEkp: {key: string; until: number; value: Promise<Assessment>} | undefined;
async function releasedVersion(key: string, id: string) {
  if (!isEkpPractice(id) || fixture() || process.env.NODE_ENV !== "production") return version(key, id);
  const now = Date.now();
  if (!publicEkp || publicEkp.key !== key || publicEkp.until <= now) {
    const value = version(key, id);
    publicEkp = { key, value, until: now + 60_000 };
    void value.catch(() => { if (publicEkp?.value === value) publicEkp = undefined; });
  }
  // Isolate callers, including nested option and explanation arrays.
  return structuredClone(await publicEkp.value);
}

// A created set has no local base file. Reading its original upload before
// fetching its current publication would transfer the entire set twice.
export async function activeCreated(
  id: string, m: Manifest, now = Date.now(), kind: "Übung" | "Altfrage" = "Übung",
): Promise<Assessment | null> {
  // Public catalogue, search, exercise and daily loaders may only read exercises.
  if (family(id) !== kind) return null;
  const state = m.sets[id];
  if (!state?.created || state.hidden) return null;
  const key = liveKey(state, now);
  if (!key) return null;
  return applyRules(await releasedVersion(key, id), m, key, false);
}

export async function active(
  base: Assessment,
  m: Manifest,
  includeHidden = false,
  now = Date.now(),
): Promise<Assessment | null> {
  const state = m.sets[base.id],
    key = liveKey(state, now);
  if (state?.hidden && !includeHidden) return null;
  // A release can match the validated local base. Still apply current pauses and rules.
  const current = key && key !== digest(base) ? await version(key, base.id) : base;
  return applyRules(current, m, key, includeHidden);
}

function applyRules(a: Assessment, m: Manifest, key: string | undefined, includeHidden: boolean): Assessment {
  const state = m.sets[a.id];
  const paused = new Set(includeHidden ? [] : state?.paused);
  const quiz = effective(m.rules, a).values;
  const contentVersion = key || digest(a);
  return {
    ...a,
    contentVersion,
    quiz: {
      shuffle: quiz.shuffle,
      mode: quiz.mode,
      order: quiz.order,
      limit: quiz.limit,
      feedback: quiz.feedback,
    },
    questions: a.questions
      .filter((q) => !paused.has(q.id))
      .map((q) => {
        const { structuredExplanation: s, ...rest } = q;
        const safe = s ? { ...s } : undefined;
        if (safe) {
          if (safe.reviewNote) safe.needsReview = true;
          delete safe.reviewNote;
          delete safe.sourceNote;
        }
        return {
          ...rest,
          structuredExplanation: safe,
          contentVersion: digest(q),
          shuffleOptions: m.rules["question/" + identity(a.id, q.id)]?.shuffle ?? quiz.shuffle,
        };
      }),
  };
}
export async function serve(items: Assessment[], includeHidden = false) {
  if (!enabled()) return items;
  const { data } = await readManifest();
  const results = await Promise.all(items.map((a) => active(a, data, includeHidden)));
  return results.filter((a): a is Assessment => !!a);
}

// Historical reads are limited to this set's release history. Draft hashes never confer access.
export async function historical(current: Assessment, key: string | null) {
  if (!key) return current;
  if (!enabled()) return null;
  const { data: m } = await readManifest();
  const state = m.sets[current.id];
  if (key === current.contentVersion && !state?.paused?.length) return current;
  if (!key.match(/^[a-f0-9]{32}$/) || state?.hidden) return null;
  // The original J3 edition was published as a base, without a revision
  // store entry. Rebuild it from the approved file, never from a live edit.
  const prior = Object.hasOwn(j3Introductions, current.id) && j3Introductions[current.id];
  if (prior && key === prior.revision && Object.hasOwn(j3Hashes, prior.file)) {
    const base = await indexedBase({
      file: prior.file, assessment: { id: current.id }, revision: j3Hashes[prior.file],
    });
    const original = { ...base, questions: base.questions.slice(5) };
    if (original.questions.length !== 20 || digest(original) !== key) return null;
    return applyRules(original, m, key, false);
  }
  if (!state) return null;
  if (
    current.contentVersion !== key &&
    state.original !== key &&
    !state.history.some(
      (h) =>
        h.version === key &&
        (h.action === "publish" ||
          h.action === "restore" ||
          (h.action === "schedule" && h.until && Date.parse(h.until) < Date.now())),
    )
  )
    return null;
  const previous = await version(key, current.id);
  if (!previous.active) return null;
  return active(previous, {
    ...m,
    sets: { ...m.sets, [previous.id]: { ...state, published: key, pending: undefined, paused: [] } },
  });
}

// Only replace a source which has already passed this route’s audience and scope checks.
export async function pinSources(items: Assessment[], versions?: Record<string, string>) {
  if (!versions || !Object.keys(versions).length) return items;
  if (Object.keys(versions).length > 100) throw new Failure("Zu viele Quellen.");
  const pinned = await Promise.all(
    items.map(async (a) => {
      if (!Object.hasOwn(versions, a.id)) return a;
      const previous = await historical(a, versions[a.id]);
      if (!previous) throw new Failure("Version der Mischrunde nicht verfügbar.", 409);
      return previous;
    }),
  );
  return pinned;
}
export function sourceHeader(headers: Headers) {
  const value = headers.get("x-atlas-sources");
  if (!value) return;
  const parsed = JSON.parse(decodeURIComponent(value));
  if (
    !parsed ||
    typeof parsed !== "object" ||
    Array.isArray(parsed) ||
    Object.values(parsed).some((v) => typeof v !== "string" || !/^[a-f0-9]{32}$/.test(v))
  )
    throw new Failure("Quellenangaben ungültig.");
  return parsed as Record<string, string>;
}
