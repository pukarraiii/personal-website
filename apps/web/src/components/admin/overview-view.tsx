import Link from "next/link";
import type { OverviewData } from "../../lib/api/account";
import { formatDateTime } from "../../lib/format-date";
import { format, messages } from "../../lib/i18n/messages";
import { Notice } from "../forms/notice";

const m = messages.overview;
const STATES = ["DRAFT", "SCHEDULED", "PUBLISHED", "UNPUBLISHED", "TRASH"] as const;

// FR-DSH-02 (content by state, what is scheduled) and FR-DSH-05 (things that need attention).
// Plain markup, no state, so it renders on the server.
export function OverviewView({ data }: { data: OverviewData }) {
  return (
    <>
      {data.content ? (
        <>
          <section className="tp-section" aria-labelledby="ov-content">
            <h2 id="ov-content">{m.contentTitle}</h2>
            <p className="tp-lead-left">{m.contentLead}</p>
            <table className="tp-table tp-count-table">
              <thead>
                <tr>
                  <th scope="col">{m.state}</th>
                  <th scope="col">{m.count}</th>
                </tr>
              </thead>
              <tbody>
                {STATES.map((state) => (
                  <tr key={state}>
                    <th scope="row">{m.states[state]}</th>
                    <td data-label={m.count}>{data.content?.counts[state] ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="tp-section" aria-labelledby="ov-scheduled">
            <h2 id="ov-scheduled">{m.scheduledTitle}</h2>
            {data.content.scheduled.length === 0 ? (
              <p className="tp-muted">{m.scheduledNone}</p>
            ) : (
              <ul className="tp-list">
                {data.content.scheduled.map((item) => (
                  <li key={item.id}>
                    <span>
                      {item.title}{" "}
                      <span className="tp-muted">({m.types[item.type] ?? item.type})</span>
                    </span>
                    <time dateTime={item.scheduledFor}>{formatDateTime(item.scheduledFor)}</time>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}

      {data.alerts ? (
        <section className="tp-section" aria-labelledby="ov-attention">
          <h2 id="ov-attention">{m.attentionTitle}</h2>
          {data.alerts.length === 0 ? (
            <p className="tp-muted">{m.attentionNone}</p>
          ) : (
            <div className="tp-alerts">
              {data.alerts.map((alert) => {
                const text = m.alerts[alert.id];
                if (!text) return null;
                return (
                  <Notice
                    key={alert.id}
                    tone={alert.severity === "info" ? "info" : alert.severity}
                    title={format(alert.count === 1 ? text.one : text.many, {
                      count: String(alert.count),
                    })}
                  >
                    {alert.latestAt ? (
                      <p className="tp-muted">
                        {format(m.latest, { time: formatDateTime(alert.latestAt) })}
                      </p>
                    ) : null}
                    {text.action ? (
                      <Link href={`/admin/audit?action=${text.action}`} className="tp-textbtn">
                        {m.seeLog}
                      </Link>
                    ) : null}
                  </Notice>
                );
              })}
            </div>
          )}
        </section>
      ) : null}
    </>
  );
}
