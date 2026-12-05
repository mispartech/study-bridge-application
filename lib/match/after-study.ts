import type { Tables } from "@/lib/db/database.types"

import { STALE_DAYS } from "./careers"

/**
 * "Life after study" for one programme (docs/CANADA_V1_PLAN.md, step F): what it takes to work in the careers it
 * leads to, the job market and rent in its city, living-cost lines, and opportunities for the student's goals.
 * Only current, sourced records for the programme's own country, region and city; anything older than
 * STALE_DAYS is left out rather than shown as fact.
 */

type Sourced = { source_url: string; last_verified_at: string }

export type AfterStudyData = {
  occupations: Pick<Tables<"occupation">, "id" | "code" | "title" | "country">[]
  links: { occupation_id: string }[]
  licensing: Tables<"licensing_path">[]
  markets: Tables<"city_job_market">[]
  rents: Tables<"rent_area">[]
  opportunities: Tables<"opportunity">[]
  cityCosts: Pick<Tables<"city_cost">, "living_breakdown" | "currency" | "source_url" | "last_verified_at">[]
}

export type Place = { country: string; region: string; city: string }

export type AfterStudyView = {
  careers: {
    code: string
    title: string
    licensing:
      | (Sourced & {
          regulated: boolean
          regulator: string | null
          credential: string | null
          steps: string[]
          typical_months: number | null
          typical_cost: { minor: string; currency: string } | null
          local_experience_required: boolean | null
          foreign_credentials_assessed: boolean | null
          region: string | null
        })
      | null
    market:
      (Sourced & { outlook: string; median_wage: { minor: string; currency: string; period: string } | null }) | null
  }[]
  rents: (Sourced & {
    area: string
    home_type: string
    low_minor: string
    high_minor: string
    currency: string
    note: string
  })[]
  living: (Sourced & { lines: { item: string; minor: string }[]; currency: string }) | null
  opportunities: (Sourced & { pathway_key: string; kind: string; title: string; description: string; url: string })[]
}

const DAY_MS = 86_400_000
const current = (iso: string, now: Date) => (now.getTime() - new Date(iso).getTime()) / DAY_MS <= STALE_DAYS
const sourced = (r: Sourced) => ({ source_url: r.source_url, last_verified_at: r.last_verified_at })
const LIVING_ORDER = ["food", "transport", "phone", "utilities", "internet", "other"]

export function afterStudy(data: AfterStudyData, place: Place, goals: readonly string[], now: Date): AfterStudyView {
  const linked = new Set(data.links.map((l) => l.occupation_id))
  const careers = data.occupations
    .filter((o) => linked.has(o.id) && o.country === place.country)
    .map((o) => {
      const paths = data.licensing.filter(
        (l) =>
          l.occupation_id === o.id && (l.region === place.region || l.region === "") && current(l.last_verified_at, now)
      )
      // The province's own path wins over a national one.
      const path = paths.find((l) => l.region === place.region) ?? paths.find((l) => l.region === "") ?? null
      const market =
        data.markets.find(
          (m) =>
            m.occupation_id === o.id &&
            m.country === place.country &&
            m.city === place.city &&
            current(m.last_verified_at, now)
        ) ?? null
      return {
        code: o.code,
        title: o.title,
        licensing: path && {
          ...sourced(path),
          regulated: path.regulated,
          regulator: path.regulator,
          credential: path.credential,
          steps: path.steps,
          typical_months: path.typical_months,
          typical_cost:
            path.typical_cost_minor !== null && path.currency
              ? { minor: String(path.typical_cost_minor), currency: path.currency }
              : null,
          local_experience_required: path.local_experience_required,
          foreign_credentials_assessed: path.foreign_credentials_assessed,
          region: path.region || null,
        },
        market: market && {
          ...sourced(market),
          outlook: market.outlook,
          median_wage:
            market.median_wage_minor !== null && market.wage_currency && market.wage_period
              ? { minor: String(market.median_wage_minor), currency: market.wage_currency, period: market.wage_period }
              : null,
        },
      }
    })

  const rents = data.rents
    .filter((r) => r.country === place.country && r.city === place.city && current(r.last_verified_at, now))
    .sort((a, b) => a.area.localeCompare(b.area) || a.rent_low_minor - b.rent_low_minor)
    .map((r) => ({
      ...sourced(r),
      area: r.area,
      home_type: r.home_type,
      low_minor: String(r.rent_low_minor),
      high_minor: String(r.rent_high_minor),
      currency: r.currency,
      note: r.note,
    }))

  const costs = data.cityCosts.find(
    (c) => c.living_breakdown && typeof c.living_breakdown === "object" && current(c.last_verified_at, now)
  )
  const breakdown = (costs?.living_breakdown ?? {}) as Record<string, unknown>
  const lines = Object.entries(breakdown)
    .filter((e): e is [string, number] => typeof e[1] === "number" && Number.isInteger(e[1]) && e[1] >= 0)
    .sort((a, b) => LIVING_ORDER.indexOf(a[0]) - LIVING_ORDER.indexOf(b[0]))
    .map(([item, minor]) => ({ item, minor: String(minor) }))

  const opportunities = data.opportunities
    .filter(
      (o) =>
        o.active &&
        goals.includes(o.pathway_key) &&
        (o.country === null || o.country === place.country) &&
        (o.region === "" || o.region === place.region) &&
        current(o.last_verified_at, now)
    )
    .map((o) => ({
      ...sourced(o),
      pathway_key: o.pathway_key,
      kind: o.kind,
      title: o.title,
      description: o.description,
      url: o.url,
    }))

  return {
    careers,
    rents,
    living: costs && lines.length ? { ...sourced(costs), currency: costs.currency, lines } : null,
    opportunities,
  }
}
