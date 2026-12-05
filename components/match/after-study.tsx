"use client"

import * as React from "react"

import { Button } from "@/components/ui/button"
import type { AfterStudyView } from "@/lib/match/after-study"
import { formatShort, type Currency } from "@/lib/money"

const HOME_LABEL: Record<string, string> = {
  room: "Room",
  studio: "Studio",
  one_bed: "1 bedroom",
  two_bed: "2 bedrooms",
}
const KIND_LABEL: Record<string, string> = {
  community: "Community",
  programme: "Programme",
  professional_body: "Professional body",
  event: "Event",
  incubator: "Incubator",
  funding: "Funding",
}
const money = (minor: string, currency: string) => formatShort(BigInt(minor), currency as Currency)
const verified = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })

function Source({ url, at }: { url: string; at: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="text-xs text-muted-foreground underline underline-offset-2"
    >
      Source, checked {verified(at)}
    </a>
  )
}

/**
 * Loaded only when the student asks, so the programme page stays light on slow connections. Shows only what
 * sourced, current records say; a missing section says so rather than guessing.
 */
export function AfterStudy({ programmeId, goals }: { programmeId: string; goals: string[] }) {
  const [state, setState] = React.useState<"idle" | "loading" | "failed" | AfterStudyView>("idle")

  async function load() {
    setState("loading")
    try {
      const res = await fetch(`/api/programmes/${programmeId}/after-study?goals=${encodeURIComponent(goals.join(","))}`)
      setState(res.ok ? ((await res.json()) as AfterStudyView) : "failed")
    } catch {
      setState("failed")
    }
  }

  if (state === "idle" || state === "loading" || state === "failed") {
    return (
      <div className="flex flex-col items-start gap-2">
        <p className="text-muted-foreground">
          Licensing, the local job market, where to rent and what living costs, from official sources.
        </p>
        <Button
          variant="outline"
          onClick={() => void load()}
          loading={state === "loading"}
          data-testid="after-study-open"
        >
          {state === "failed" ? "Try again" : "Show life after study"}
        </Button>
        {state === "failed" && (
          <p className="text-sm text-danger-strong">That didn&apos;t load. Check your connection.</p>
        )}
      </div>
    )
  }

  const v = state
  const empty = v.careers.length === 0 && v.rents.length === 0 && !v.living && v.opportunities.length === 0
  return (
    <div data-testid="after-study" className="flex flex-col gap-4">
      {empty && <p className="text-muted-foreground">We don&apos;t hold checked information for this programme yet.</p>}

      {v.careers.map((c) => (
        <div key={c.code} className="flex flex-col gap-1" data-testid="after-study-career">
          <h3 className="font-semibold">{c.title}</h3>
          {c.licensing ? (
            c.licensing.regulated ? (
              <div className="flex flex-col gap-1">
                <p>
                  To practise{c.licensing.region ? ` in ${c.licensing.region}` : ""} you need{" "}
                  {c.licensing.credential ?? "a licence"}
                  {c.licensing.regulator ? ` from ${c.licensing.regulator}` : ""}.
                </p>
                {c.licensing.steps.length > 0 && (
                  <ol className="list-decimal pl-5">
                    {c.licensing.steps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                )}
                {(c.licensing.typical_months || c.licensing.typical_cost) && (
                  <p className="text-muted-foreground">
                    Typically{c.licensing.typical_months ? ` ${c.licensing.typical_months} months` : ""}
                    {c.licensing.typical_cost
                      ? `${c.licensing.typical_months ? "," : ""} about ${money(c.licensing.typical_cost.minor, c.licensing.typical_cost.currency)}`
                      : ""}
                    .
                  </p>
                )}
                {c.licensing.foreign_credentials_assessed === true && <p>Foreign qualifications are assessed.</p>}
                {c.licensing.local_experience_required === true && <p>Local work experience is required.</p>}
                <Source url={c.licensing.source_url} at={c.licensing.last_verified_at} />
              </div>
            ) : (
              <p>
                No licence is needed to work in this field.{" "}
                <Source url={c.licensing.source_url} at={c.licensing.last_verified_at} />
              </p>
            )
          ) : (
            <p className="text-muted-foreground">We haven&apos;t checked licensing for this career yet.</p>
          )}
          {c.market && (
            <p>
              Job market here: {c.market.outlook}
              {c.market.median_wage
                ? `. Median pay ${money(c.market.median_wage.minor, c.market.median_wage.currency)} a ${c.market.median_wage.period}`
                : ""}
              . <Source url={c.market.source_url} at={c.market.last_verified_at} />
            </p>
          )}
        </div>
      ))}

      {v.rents.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="font-semibold">Where to rent</h3>
          <ul className="flex flex-col gap-1" data-testid="rent-areas">
            {v.rents.map((r) => (
              <li key={`${r.area}-${r.home_type}`}>
                {r.area}, {HOME_LABEL[r.home_type] ?? r.home_type}: {money(r.low_minor, r.currency)} to{" "}
                {money(r.high_minor, r.currency)} a month{r.note ? ` (${r.note})` : ""}.{" "}
                <Source url={r.source_url} at={r.last_verified_at} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {v.living && (
        <div className="flex flex-col gap-1">
          <h3 className="font-semibold">Living costs a month</h3>
          <ul>
            {v.living.lines.map((l) => (
              <li key={l.item} className="capitalize">
                {l.item}: {money(l.minor, v.living!.currency)}
              </li>
            ))}
          </ul>
          <Source url={v.living.source_url} at={v.living.last_verified_at} />
        </div>
      )}

      {v.opportunities.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="font-semibold">For your goals</h3>
          <ul className="flex flex-col gap-2">
            {v.opportunities.map((o) => (
              <li key={o.url}>
                <a
                  href={o.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium underline underline-offset-4"
                >
                  {o.title}
                </a>{" "}
                <span className="text-xs text-muted-foreground">{KIND_LABEL[o.kind] ?? o.kind}</span>
                {o.description && <span className="block">{o.description}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
