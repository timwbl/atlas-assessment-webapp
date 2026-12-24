"use client";

import { getStoredSession, restRequest } from "../supabaseClient";
import type { QuickTrainingType, QuizMode } from "../types";

export type Area = "home" | "exercises" | "past" | "training" | "progress" | "documents" | "quiz" | "result" | "other";
export type Format = "questions" | "past" | "self" | "practice" | "daily";
export type Round = {
  id: string; catalog: string; title: string; kind: Format; mode: QuizMode; quick: QuickTrainingType;
  year?: number; block?: string; semester?: string; exam?: string;
};
export type Action = "start" | "resume" | "restart" | "finish";
type Signal = {
  stream: string; seq: number; at: number; input: number; area: Area;
  event?: Action | "open"; key?: string; round?: Round; hidden?: boolean;
};
type Config = { enabled: boolean; epoch: string; heartbeat: number; idle: number };
type RoundContext = { owner: string; round: Round; action: Action };
const queuePrefix = "atlas:activity:pending:v1:";
const cacheKey = "atlas:activity:session:v1";
const day = 86400000;
const now = () => Date.now();
const visible = () => document.visibilityState === "visible" && !("prerendering" in document && document.prerendering);

export function activityArea(path: string): Area | undefined {
  if (path === "/") return "home";
  const area = path.split("/")[1];
  if (["admin", "auth", "settings", "abo", "datenschutz", "nutzungsbedingungen", "maintenance"].includes(area)) return;
  if (area === "quiz") return "quiz";
  if (area === "altfragen") return "past";
  if (area === "assessment" || area === "assessments" || area === "blocks") return "exercises";
  if (area === "downloads") return "documents";
  if (area === "train") return "training";
  if (area === "progress") return "progress";
  return "other";
}

function safely(fn: () => void) {
  try { fn(); } catch { /* Analytics must never interrupt study or sync. */ }
}

// Only rare lifecycle messages are persisted. Dropped heartbeats are never
// replayed. Unique storage keys avoid destructive merges between tabs.
function pending(owner: string, epoch: string): Signal[] {
  const messages: Signal[] = [];
  safely(() => {
    for (let i = localStorage.length - 1; i >= 0; --i) {
      const key = localStorage.key(i);
      if (!key?.startsWith(queuePrefix)) continue;
      try {
        const entry = JSON.parse(localStorage.getItem(key) || "null");
        if (!entry?.signal?.key || entry.signal.at < now() - day || entry.epoch !== epoch) localStorage.removeItem(key);
        else if (entry.owner === owner) messages.push(entry.signal);
      } catch { localStorage.removeItem(key); }
    }
  });
  const order = { open:0, start:1, restart:1, resume:2, finish:3 };
  return messages.sort((a,b) => a.at-b.at || order[a.event || "open"]-order[b.event || "open"]);
}

export class ActivityClient {
  private stream = crypto.randomUUID();
  private seq = 0;
  private last = 0;
  private sent = 0;
  private opened = false;
  private area?: Area;
  private current?: Round;
  private waiting?: RoundContext;
  private config?: Config;
  private loading = false;
  private stopped = false;
  private outbox = new Map<string,Signal>();
  private inFlight = false;
  private retryAt = 0;
  private failures = 0;
  private poll?: number;
  private started = new Set<string>();
  private knownEpoch?: string;
  private configRetry = 0;

  constructor(private owner: string) {
    // A reload while offline can retain events for an already enabled account.
    // A fresh config and matching deployment are still necessary before sending.
    safely(() => {
      const cached = JSON.parse(sessionStorage.getItem(cacheKey) || "null");
      if (cached?.owner === owner && cached.checked > now() - day) this.knownEpoch = cached.epoch;
    });
  }

  private token() {
    const session = getStoredSession();
    return session?.user.id === this.owner ? session.access_token : undefined;
  }

  async configure() {
    if (this.loading || this.stopped || this.config || !navigator.onLine || this.configRetry > now()) return;
    this.loading = true;
    try {
      const token = this.token();
      if (!token) return;
      const config = await restRequest<Config>("rpc/atlas_activity_config", {
        method: "POST", body: "{}", cache: "no-store", signal: AbortSignal.timeout(8000)
      }, token);
      if (this.stopped || !this.token()) return;
      this.config = config;
      const epochChanged = this.knownEpoch && this.knownEpoch !== config.epoch;
      this.knownEpoch = config.enabled ? config.epoch : undefined;
      safely(() => {
        if (config.enabled) sessionStorage.setItem(cacheKey, JSON.stringify({
          owner: this.owner, epoch: config.epoch, checked: now()
        }));
        else sessionStorage.removeItem(cacheKey);
      });
      if (!config.enabled) {
        this.outbox.clear();
        pending(this.owner, "");
        return;
      }
      const initial = epochChanged ? [] : [...this.outbox.values()];
      this.outbox.clear();
      for (const item of pending(this.owner, config.epoch)) this.remember(item);
      for (const item of initial) this.remember(item);
      this.schedule();
      this.flush();
    } catch { this.configRetry = now() + 15000; }
    finally { this.loading = false; }
  }

  private remember(signal: Signal) {
    if (!signal.key || this.config?.enabled === false) return;
    this.outbox.set(signal.key, signal);
    while (this.outbox.size > 96) {
      const oldest = this.outbox.keys().next().value!;
      this.outbox.delete(oldest);
      safely(() => localStorage.removeItem(queuePrefix + oldest));
    }
    if (this.knownEpoch) safely(() => localStorage.setItem(queuePrefix + signal.key, JSON.stringify({
      owner: this.owner, epoch: this.knownEpoch, signal
    })));
  }

  private schedule() {
    window.clearTimeout(this.poll);
    if (this.stopped || !this.config?.enabled || !visible() || (!this.last && !this.outbox.size)) return;
    const due = this.last ? this.sent + this.config.heartbeat*1000 : now() + 30000;
    this.poll = window.setTimeout(() => safely(() => this.tick()), Math.max(250, due - now()));
  }

  private flush(pulse?: Signal, final = false) {
    if (!this.config?.enabled || !navigator.onLine || this.stopped ||
        (!final && (this.inFlight || now() < this.retryAt))) return;
    const token = this.token();
    if (!token) return;
    const batch = [...this.outbox.values()].slice(0, 24);
    if (pulse) batch.push(pulse);
    if (!batch.length) return;
    if (!final) this.inFlight = true;
    void restRequest<boolean>("rpc/atlas_activity_record", {
      method: "POST", cache: "no-store", keepalive: final, signal: AbortSignal.timeout(8500),
      body: JSON.stringify({deployment_id: this.config.epoch, batch})
    }, token).then(accepted => {
      if (!accepted && this.config) {
        this.config.enabled = false;
        this.knownEpoch = undefined;
        this.outbox.clear();
        safely(() => sessionStorage.removeItem(cacheKey));
        pending(this.owner,"");
      }
      for (const signal of batch) if (signal.key) {
        this.outbox.delete(signal.key);
        safely(() => localStorage.removeItem(queuePrefix + signal.key));
      }
      this.failures = 0;
      this.retryAt = 0;
    }).catch(() => {
      this.retryAt = now() + Math.min(60000,2000 * (2 ** Math.min(5,this.failures++)));
    }).finally(() => {
      if (!final) {
        this.inFlight = false;
        if (this.outbox.size && !this.stopped && visible()) safely(() => this.flush());
      }
    });
  }

  private signal(event?: Signal["event"], hidden = false) {
    if (!this.area || !this.last || this.config?.enabled === false) return;
    const signal: Signal = {
      at: now(), input: this.last, seq: ++this.seq, stream: this.stream,
      area: this.area, round: this.current, hidden: hidden || undefined
    };
    this.sent = signal.at;
    if (event) {
      signal.event = event;
      signal.key = crypto.randomUUID();
      this.remember(signal);
      this.flush();
    } else this.flush(signal, hidden);
    if (!hidden) this.schedule();
  }

  navigate(area: Area | undefined) {
    if (area === this.area) return;
    if (!area) this.hide();
    this.area = area;
    if (area !== "quiz" && area !== "training") {
      if (this.current) this.started.delete(this.current.id + ":resume");
      this.current = undefined;
      this.waiting = undefined;
    }
    if (area && this.last && visible() && this.last > now() - this.idleMs) this.signal();
  }

  private get idleMs() { return (this.config?.idle ?? 300)*1000; }

  interact() {
    if (!visible() || !this.area || this.stopped || this.config?.enabled === false) return;
    const at = now();
    if (!this.config && at-this.sent > 10000) void this.configure();
    if (this.waiting) {
      const next = this.waiting;
      this.waiting = undefined;
      this.learn(next,true);
      return;
    }
    const expired = !this.last || at-this.last >= this.idleMs;
    this.last = at;
    if (!this.opened) { this.opened = true; this.signal("open"); }
    else if (expired || at - this.sent >= (this.config?.heartbeat ?? 30)*1000) this.signal();
  }

  learn(next: RoundContext, confirmed = false) {
    if (this.stopped || this.owner !== next.owner || !this.area || this.config?.enabled === false) return;
    const key = next.round.id + ":" + next.action;
    if (this.started.has(key)) return;
    // Restoring a saved exercise alone proves no interaction. On reload or
    // cross-device resume wait for actual input, even if the tab is visible.
    if (!visible() || (!confirmed && next.action === "resume" && (!this.last || now()-this.last>15000))) {
      this.waiting = next;
      return;
    }
    this.waiting = undefined;
    this.current = next.round;
    this.area = "quiz";
    this.started.add(key);
    this.opened = true;
    this.last = now();
    this.signal(next.action);
    if (next.action === "finish") {
      this.current = undefined;
      this.area = "result";
      this.last = 0;
    }
  }

  leaveRound(id: string) {
    if (this.waiting?.round.id === id) this.waiting = undefined;
    this.started.delete(id + ":resume");
    if (this.current?.id !== id) return;
    this.current = undefined;
    if (this.last) this.signal(undefined,true);
    this.last = 0;
  }

  tick() {
    if (!visible() || this.stopped || !this.config?.enabled) return;
    if (!this.last || now()-this.last>=this.idleMs) {
      this.last = 0;
      if (this.outbox.size) this.flush();
      this.schedule();
      return;
    }
    if (now()-this.sent >= this.config.heartbeat*1000 - 250) this.signal();
    else {
      if (this.outbox.size) this.flush();
      this.schedule();
    }
  }

  hide() {
    window.clearTimeout(this.poll);
    if (this.last) this.signal(undefined,true);
    else if (this.outbox.size) this.flush(undefined,true);
    this.last = 0;
  }

  reconnect() {
    if (!visible()) return;
    this.retryAt = 0;
    this.configRetry = 0;
    if (!this.config) void this.configure();
    else this.tick();
  }

  dispose() {
    this.hide();
    if (!this.token()) {
      // Do not keep a signed-out account's offline queue on a shared device.
      safely(() => {
        for (let i=localStorage.length-1;i>=0;i--) {
          const key=localStorage.key(i);
          if (!key?.startsWith(queuePrefix)) continue;
          const entry=JSON.parse(localStorage.getItem(key) || "null");
          if (entry?.owner===this.owner) localStorage.removeItem(key);
        }
      });
      safely(() => {
        if (JSON.parse(sessionStorage.getItem(cacheKey) || "null")?.owner===this.owner) sessionStorage.removeItem(cacheKey);
      });
    }
    this.stopped = true;
    window.clearTimeout(this.poll);
  }
}

let tracking: ActivityClient | undefined;
let context: RoundContext | undefined;

export function mountActivity(owner: string, path: string) {
  safely(() => {
    const client = new ActivityClient(owner);
    tracking = client;
    client.navigate(activityArea(path));
    if (context) client.learn(context);
    void client.configure();
  });
  return () => {
    safely(() => tracking?.dispose());
    tracking = undefined;
  };
}
export function updateArea(path: string) { safely(() => tracking?.navigate(activityArea(path))); }
export function recordInteraction(event: Event) { if (event.isTrusted) safely(() => tracking?.interact()); }
export function visibilityChanged() { safely(() => visible() ? tracking?.reconnect() : tracking?.hide()); }
export function endPresence() { safely(() => tracking?.hide()); }

export function studyEvent(owner: string, round: Round, action: Action) {
  context = { owner, round, action };
  const current = context;
  // Coalesce StrictMode effect replay and avoid sending before the quiz has rendered.
  queueMicrotask(() => {
    if (context === current) safely(() => tracking?.learn(current));
  });
  return () => {
    if (context === current) context = undefined;
    queueMicrotask(() => {
      if (context?.round.id !== round.id) safely(() => tracking?.leaveRound(round.id));
    });
  };
}
