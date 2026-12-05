import { describe, expect, it } from "vitest"

import { afterStudyInput } from "@/lib/admin/after-study"

import { afterStudy, type AfterStudyData } from "./after-study"

const now = new Date("2026-12-05T12:00:00Z")
const fresh = "2026-12-01T00:00:00Z"
const stale = "2026-06-01T00:00:00Z"
const source_url = "https://www.example.org/source"
const content = {
  source_url,
  last_verified_at: fresh,
  confidence: "official" as const,
  created_at: fresh,
  updated_at: fresh,
}
const place = { country: "CA", region: "Ontario", city: "Toronto" }

function data(): AfterStudyData {
  return {
    occupations: [
      { id: "rn", code: "31301", title: "Registered nurses", country: "CA" },
      { id: "dev", code: "21232", title: "Software developers", country: "CA" },
      { id: "uk", code: "2231", title: "Nurses", country: "UK" },
    ],
    links: [{ occupation_id: "rn" }, { occupation_id: "dev" }, { occupation_id: "uk" }],
    licensing: [
      {
        id: "l1",
        occupation_id: "rn",
        region: "",
        regulated: true,
        regulator: "National body",
        credential: "National licence",
        steps: ["Step"],
        typical_months: null,
        typical_cost_minor: null,
        currency: null,
        local_experience_required: null,
        foreign_credentials_assessed: null,
        ...content,
      },
      {
        id: "l2",
        occupation_id: "rn",
        region: "Ontario",
        regulated: true,
        regulator: "College of Nurses of Ontario",
        credential: "RN registration",
        steps: ["Apply to NNAS", "Pass the NCLEX-RN"],
        typical_months: 12,
        typical_cost_minor: 150_000,
        currency: "CAD",
        local_experience_required: false,
        foreign_credentials_assessed: true,
        ...content,
      },
      {
        id: "l3",
        occupation_id: "dev",
        region: "",
        regulated: false,
        regulator: null,
        credential: null,
        steps: [],
        typical_months: null,
        typical_cost_minor: null,
        currency: null,
        local_experience_required: null,
        foreign_credentials_assessed: null,
        ...content,
      },
    ],
    markets: [
      {
        id: "m1",
        occupation_id: "rn",
        country: "CA",
        city: "Toronto",
        outlook: "Good",
        median_wage_minor: 4_500,
        wage_currency: "CAD",
        wage_period: "hour",
        ...content,
      },
      {
        id: "m2",
        occupation_id: "rn",
        country: "CA",
        city: "Halifax",
        outlook: "Fair",
        median_wage_minor: null,
        wage_currency: null,
        wage_period: null,
        ...content,
      },
    ],
    rents: [
      {
        id: "r1",
        country: "CA",
        city: "Toronto",
        area: "Scarborough",
        home_type: "room",
        rent_low_minor: 90_000,
        rent_high_minor: 120_000,
        currency: "CAD",
        note: "",
        ...content,
      },
      {
        id: "r2",
        country: "CA",
        city: "Halifax",
        area: "North End",
        home_type: "room",
        rent_low_minor: 70_000,
        rent_high_minor: 90_000,
        currency: "CAD",
        note: "",
        ...content,
      },
      {
        id: "r3",
        country: "CA",
        city: "Toronto",
        area: "Old",
        home_type: "studio",
        rent_low_minor: 1,
        rent_high_minor: 2,
        currency: "CAD",
        note: "",
        ...content,
        last_verified_at: stale,
      },
    ],
    opportunities: [
      {
        id: "o1",
        pathway_key: "business",
        country: "CA",
        region: "Ontario",
        kind: "incubator",
        title: "Ontario incubator",
        description: "",
        url: "https://a.example",
        active: true,
        ...content,
      },
      {
        id: "o2",
        pathway_key: "business",
        country: "CA",
        region: "Nova Scotia",
        kind: "incubator",
        title: "NS incubator",
        description: "",
        url: "https://b.example",
        active: true,
        ...content,
      },
      {
        id: "o3",
        pathway_key: "academic",
        country: null,
        region: "",
        kind: "community",
        title: "Anywhere network",
        description: "",
        url: "https://c.example",
        active: true,
        ...content,
      },
      {
        id: "o4",
        pathway_key: "business",
        country: "CA",
        region: "",
        kind: "programme",
        title: "Switched off",
        description: "",
        url: "https://d.example",
        active: false,
        ...content,
      },
    ],
    cityCosts: [
      {
        living_breakdown: { transport: 15_600, food: 40_000, bogus: "x" },
        currency: "CAD",
        source_url,
        last_verified_at: fresh,
      },
    ],
  }
}

describe("life after study", () => {
  it("shows the province's own licensing path ahead of a national one, and says when no licence is needed", () => {
    const v = afterStudy(data(), place, [], now)
    expect(v.careers.map((c) => c.code)).toEqual(["31301", "21232"])
    expect(v.careers[0]!.licensing).toMatchObject({
      regulator: "College of Nurses of Ontario",
      region: "Ontario",
      typical_cost: { minor: "150000", currency: "CAD" },
    })
    expect(v.careers[1]!.licensing).toMatchObject({ regulated: false, regulator: null })
    const halifax = afterStudy(data(), { ...place, region: "Nova Scotia" }, [], now)
    expect(halifax.careers[0]!.licensing).toMatchObject({ regulator: "National body", region: null })
  })

  it("keeps to the programme's own country, city and linked careers", () => {
    const v = afterStudy(data(), place, [], now)
    expect(v.careers.some((c) => c.code === "2231")).toBe(false)
    expect(v.careers[0]!.market).toMatchObject({ outlook: "Good", median_wage: { minor: "4500", period: "hour" } })
    expect(v.rents.map((r) => r.area)).toEqual(["Scarborough"])
    const unlinked = afterStudy({ ...data(), links: [] }, place, [], now)
    expect(unlinked.careers).toEqual([])
  })

  it("leaves out anything over the freshness limit", () => {
    const d = data()
    d.licensing.forEach((l) => (l.last_verified_at = stale))
    d.markets.forEach((m) => (m.last_verified_at = stale))
    const v = afterStudy(d, place, [], now)
    expect(v.careers.every((c) => c.licensing === null && c.market === null)).toBe(true)
    expect(v.rents.find((r) => r.area === "Old")).toBeUndefined()
  })

  it("shows opportunities only for the student's goals, in their place, and switched on", () => {
    expect(afterStudy(data(), place, [], now).opportunities).toEqual([])
    const v = afterStudy(data(), place, ["business", "academic"], now)
    expect(v.opportunities.map((o) => o.title)).toEqual(["Ontario incubator", "Anywhere network"])
  })

  it("lists only valid living-cost lines, in a fixed order", () => {
    const v = afterStudy(data(), place, [], now)
    expect(v.living?.lines).toEqual([
      { item: "food", minor: "40000" },
      { item: "transport", minor: "15600" },
    ])
    expect(afterStudy({ ...data(), cityCosts: [] }, place, [], now).living).toBeNull()
  })
})

describe("what editors can enter", () => {
  const licensing = {
    kind: "licensing",
    occupation_id: "00000000-0000-4000-8000-000000000001",
    regulated: true,
    regulator: "College of Nurses of Ontario",
    credential: "RN registration",
    source_url,
  }

  it("needs a regulator and credential for regulated careers, and none for unregulated ones", () => {
    expect(afterStudyInput.safeParse(licensing).success).toBe(true)
    expect(afterStudyInput.safeParse({ ...licensing, regulator: null }).success).toBe(false)
    expect(
      afterStudyInput.safeParse({ ...licensing, regulated: false, regulator: null, credential: null }).success
    ).toBe(true)
    expect(afterStudyInput.safeParse({ ...licensing, regulated: false }).success).toBe(false)
  })

  it("pairs money with its currency, keeps rent ranges the right way round, and needs https sources", () => {
    expect(afterStudyInput.safeParse({ ...licensing, typical_cost: 300 }).success).toBe(false)
    const rent = {
      kind: "rent",
      country: "CA",
      city: "Toronto",
      area: "Scarborough",
      home_type: "room",
      rent_low: 900,
      rent_high: 1200,
      currency: "CAD",
      source_url,
    }
    expect(afterStudyInput.safeParse(rent).success).toBe(true)
    expect(afterStudyInput.safeParse({ ...rent, rent_high: 800 }).success).toBe(false)
    expect(afterStudyInput.safeParse({ ...rent, source_url: "http://x.example" }).success).toBe(false)
  })
})
