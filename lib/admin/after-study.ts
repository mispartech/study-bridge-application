import { z } from "zod"

/** What data editors enter for life after study (docs/CANADA_V1_PLAN.md, step F). Money in major units. */

const https = z.url({ protocol: /^https$/, error: "Use an https link to the page you checked" })
const amount = z.number().nonnegative().max(100_000_000)
const currency = z.enum(["GBP", "CAD", "USD"])
const place = { country: z.enum(["UK", "CA", "US"]), city: z.string().trim().min(2).max(80) }

export const HOME_TYPES = ["room", "studio", "one_bed", "two_bed"] as const
export const OPPORTUNITY_KINDS = [
  "community",
  "programme",
  "professional_body",
  "event",
  "incubator",
  "funding",
] as const
export const LIVING_ITEMS = ["food", "transport", "phone", "utilities", "internet", "other"] as const

export const afterStudyInput = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("licensing"),
      occupation_id: z.uuid(),
      region: z.string().trim().max(60).default(""),
      regulated: z.boolean(),
      regulator: z.string().trim().max(160).nullable().default(null),
      credential: z.string().trim().max(160).nullable().default(null),
      steps: z.array(z.string().trim().min(3).max(200)).max(12).default([]),
      typical_months: z.number().int().min(1).max(120).nullable().default(null),
      typical_cost: amount.nullable().default(null),
      currency: currency.nullable().default(null),
      local_experience_required: z.boolean().nullable().default(null),
      foreign_credentials_assessed: z.boolean().nullable().default(null),
      source_url: https,
    })
    .refine((l) => (l.typical_cost === null) === (l.currency === null), {
      message: "A cost needs its currency",
      path: ["currency"],
    })
    .refine((l) => l.regulated || (!l.regulator && !l.credential && l.steps.length === 0), {
      message: "An unregulated career has no regulator, credential or steps",
      path: ["regulated"],
    })
    .refine((l) => !l.regulated || Boolean(l.regulator && l.credential), {
      message: "Name the regulator and the licence or certification",
      path: ["regulator"],
    }),
  z
    .object({
      kind: z.literal("market"),
      occupation_id: z.uuid(),
      ...place,
      outlook: z.string().trim().min(2).max(160),
      median_wage: amount.nullable().default(null),
      wage_currency: currency.nullable().default(null),
      wage_period: z.enum(["hour", "year"]).nullable().default(null),
      source_url: https,
    })
    .refine(
      (m) =>
        (m.median_wage === null) === (m.wage_currency === null) &&
        (m.median_wage === null) === (m.wage_period === null),
      { message: "Pay needs its currency and period", path: ["wage_currency"] }
    ),
  z
    .object({
      kind: z.literal("rent"),
      ...place,
      area: z.string().trim().min(2).max(80),
      home_type: z.enum(HOME_TYPES),
      rent_low: amount,
      rent_high: amount,
      currency,
      note: z.string().trim().max(200).default(""),
      source_url: https,
    })
    .refine((r) => r.rent_high >= r.rent_low, { message: "The high end is below the low end", path: ["rent_high"] }),
  z.object({
    kind: z.literal("opportunity"),
    id: z.uuid().nullable().default(null),
    pathway_key: z.string().regex(/^[a-z][a-z_]{1,39}$/),
    country: z.enum(["UK", "CA", "US"]).nullable().default(null),
    region: z.string().trim().max(60).default(""),
    type: z.enum(OPPORTUNITY_KINDS),
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().max(280).default(""),
    url: https,
    active: z.boolean().default(true),
    source_url: https,
  }),
  z.object({
    kind: z.literal("living"),
    ...place,
    lines: z
      .partialRecord(z.enum(LIVING_ITEMS), amount)
      .refine((l) => Object.keys(l).length > 0, "Give at least one line"),
    source_url: https,
  }),
])
export type AfterStudyInput = z.infer<typeof afterStudyInput>

export const minor = (major: number) => Math.round(major * 100)
