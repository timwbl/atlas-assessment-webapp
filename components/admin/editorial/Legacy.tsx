"use client";
import { useState } from "react";
import { loadQuestionQualityReviews } from "@/lib/questionQualityReviewStore";
import type { Row, Review } from "@/lib/editorial/model";
import { api, stamp, useRead, Status } from "./client";
import s from "./Desk.module.css";
export default function Legacy({ refresh }: { refresh: () => void }) {
  const [local] = useState(loadQuestionQualityReviews),
    [message, say] = useState("");
  const result = useRead<{ key: string; row?: Row; review?: Review; revision: number }[]>({
    op: "legacy",
    keys: Object.keys(local),
  });
  return (
    <div className={s.surface}>
      <h3>Lokale Reviews · Vorschau</h3>
      <Status value={result} />
      {!Object.keys(local).length && <p>In diesem Browser liegen keine früheren Entscheidungen vor.</p>}
      {result.data?.map(({ key, row, review, revision }) => (
        <div key={key}>
          <p>
            {row?.code || "Zuordnung offen"} · {key} · {local[key].reviewStatus} · {stamp(local[key].updatedAt)}
          </p>
          <small>{local[key].reviewedFlags.join(", ")}</small>
          {review ? (
            <p>
              {review.legacy === local[key].updatedAt
                ? "Bereits übernommen"
                : "Konflikt · Serverentscheidung " + review.status + " · " + stamp(review.when)}
            </p>
          ) : (
            row && (
              <button
                className={s.link}
                onClick={() =>
                  void api({
                    op: "review",
                    key: row.key,
                    revision,
                    version: row.version,
                    action: "import",
                    reason: "Lokales Review vom " + stamp(local[key].updatedAt),
                    legacy: local[key].updatedAt,
                    status: local[key].reviewStatus,
                    flags: local[key].reviewedFlags,
                  })
                    .then(() => {
                      result.refresh();
                      refresh();
                    })
                    .catch((e) => say(e.message))
                }
              >
                Geprüfte Zuordnung übernehmen
              </button>
            )
          )}
        </div>
      ))}
      <p>{message}</p>
    </div>
  );
}
