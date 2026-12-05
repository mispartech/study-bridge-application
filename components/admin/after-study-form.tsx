"use client"

import { useRouter } from "next/navigation"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { HOME_TYPES, LIVING_ITEMS, OPPORTUNITY_KINDS } from "@/lib/admin/after-study"

const input = "min-h-11 w-full rounded-button border border-border bg-surface px-3 text-sm"
const label = "flex min-w-0 flex-col gap-1 text-sm font-medium"
const KINDS = {
  licensing: "Licensing path",
  market: "Job market in a city",
  rent: "Rent in an area",
  living: "Living-cost lines for a city",
  opportunity: "Opportunity for a goal",
} as const
type Kind = keyof typeof KINDS

const text = (d: FormData, k: string) => String(d.get(k) ?? "").trim()
const num = (d: FormData, k: string) => (text(d, k) === "" ? null : Number(text(d, k)))
const yesNo = (d: FormData, k: string) => (text(d, k) === "" ? null : text(d, k) === "yes")

function Field({
  name,
  title,
  type = "text",
  required = false,
}: {
  name: string
  title: string
  type?: string
  required?: boolean
}) {
  return (
    <label className={label}>
      {title}
      <input
        name={name}
        type={type}
        required={required}
        step={type === "number" ? "0.01" : undefined}
        className={input}
      />
    </label>
  )
}

function Choice({ name, title, options }: { name: string; title: string; options: Record<string, string> }) {
  return (
    <label className={label}>
      {title}
      <select name={name} className={input}>
        {Object.entries(options).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  )
}

const CURRENCIES = { "": "—", CAD: "CAD", GBP: "GBP", USD: "USD" }
const COUNTRIES = { CA: "Canada", UK: "UK", US: "USA" }
const YES_NO = { "": "Not stated", yes: "Yes", no: "No" }

function body(kind: Kind, d: FormData) {
  const source_url = text(d, "source_url")
  if (kind === "licensing") {
    return {
      kind,
      occupation_id: text(d, "occupation_id"),
      region: text(d, "region"),
      regulated: text(d, "regulated") === "yes",
      regulator: text(d, "regulator") || null,
      credential: text(d, "credential") || null,
      steps: text(d, "steps")
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean),
      typical_months: num(d, "typical_months"),
      typical_cost: num(d, "typical_cost"),
      currency: text(d, "currency") || null,
      local_experience_required: yesNo(d, "local_experience_required"),
      foreign_credentials_assessed: yesNo(d, "foreign_credentials_assessed"),
      source_url,
    }
  }
  if (kind === "market") {
    return {
      kind,
      occupation_id: text(d, "occupation_id"),
      country: text(d, "country"),
      city: text(d, "city"),
      outlook: text(d, "outlook"),
      median_wage: num(d, "median_wage"),
      wage_currency: text(d, "currency") || null,
      wage_period: text(d, "wage_period") || null,
      source_url,
    }
  }
  if (kind === "rent") {
    return {
      kind,
      country: text(d, "country"),
      city: text(d, "city"),
      area: text(d, "area"),
      home_type: text(d, "home_type"),
      rent_low: num(d, "rent_low"),
      rent_high: num(d, "rent_high"),
      currency: text(d, "currency"),
      note: text(d, "note"),
      source_url,
    }
  }
  if (kind === "living") {
    return {
      kind,
      country: text(d, "country"),
      city: text(d, "city"),
      lines: Object.fromEntries(LIVING_ITEMS.flatMap((i) => (num(d, i) === null ? [] : [[i, num(d, i)]]))),
      source_url,
    }
  }
  return {
    kind,
    pathway_key: text(d, "pathway_key"),
    country: text(d, "country") || null,
    region: text(d, "region"),
    type: text(d, "type"),
    title: text(d, "title"),
    description: text(d, "description"),
    url: text(d, "url"),
    source_url,
  }
}

/** Adds or re-verifies one life-after-study record. Saving marks it verified today, so check the source first. */
export function AfterStudyForm({
  occupations,
  pathways,
}: {
  occupations: { id: string; label: string }[]
  pathways: { key: string; label: string }[]
}) {
  const router = useRouter()
  const [kind, setKind] = React.useState<Kind>("licensing")
  const [busy, setBusy] = React.useState(false)
  const [message, setMessage] = React.useState<{ ok: boolean; text: string } | null>(null)
  const occupationOptions = Object.fromEntries(occupations.map((o) => [o.id, o.label]))

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      const res = await fetch("/api/admin/after-study", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body(kind, new FormData(e.currentTarget))),
      })
      const out = (await res.json().catch(() => null)) as { error?: string } | null
      setMessage(
        res.ok
          ? { ok: true, text: "Saved and marked verified today." }
          : { ok: false, text: out?.error ?? "That didn't save." }
      )
      if (res.ok) router.refresh()
    } catch {
      setMessage({ ok: false, text: "No connection. Try again." })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form key={kind} onSubmit={save} className="flex flex-col gap-3" data-testid="after-study-form">
      <label className={label}>
        What are you adding?
        <select value={kind} onChange={(e) => setKind(e.target.value as Kind)} className={input}>
          {Object.entries(KINDS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        {(kind === "licensing" || kind === "market") &&
          (occupations.length ? (
            <Choice name="occupation_id" title="Career" options={occupationOptions} />
          ) : (
            <p className="text-sm text-danger-strong">Add occupations on Careers and permits first.</p>
          ))}
        {kind === "licensing" && (
          <>
            <Field name="region" title="Province or region (blank = whole country)" />
            <Choice
              name="regulated"
              title="Needs a licence or certification?"
              options={{ yes: "Yes", no: "No, unregulated" }}
            />
            <Field name="regulator" title="Regulator" />
            <Field name="credential" title="Licence or certification" />
            <label className={`${label} sm:col-span-2`}>
              Steps, one per line
              <textarea name="steps" rows={4} className={`${input} py-2`} />
            </label>
            <Field name="typical_months" title="Typical months" type="number" />
            <Field name="typical_cost" title="Typical total cost" type="number" />
            <Choice name="currency" title="Currency" options={CURRENCIES} />
            <Choice name="foreign_credentials_assessed" title="Foreign qualifications assessed?" options={YES_NO} />
            <Choice name="local_experience_required" title="Local experience required?" options={YES_NO} />
          </>
        )}
        {(kind === "market" || kind === "rent" || kind === "living") && (
          <>
            <Choice name="country" title="Country" options={COUNTRIES} />
            <Field name="city" title="City (as on the programme)" required />
          </>
        )}
        {kind === "market" && (
          <>
            <Field name="outlook" title="Outlook, as the source says it" required />
            <Field name="median_wage" title="Median pay" type="number" />
            <Choice name="currency" title="Currency" options={CURRENCIES} />
            <Choice name="wage_period" title="Per" options={{ "": "—", hour: "hour", year: "year" }} />
          </>
        )}
        {kind === "rent" && (
          <>
            <Field name="area" title="Area or neighbourhood" required />
            <Choice
              name="home_type"
              title="Home"
              options={Object.fromEntries(HOME_TYPES.map((h) => [h, h.replace("_", " ")]))}
            />
            <Field name="rent_low" title="Rent a month, from" type="number" required />
            <Field name="rent_high" title="Rent a month, to" type="number" required />
            <Choice name="currency" title="Currency" options={{ CAD: "CAD", GBP: "GBP", USD: "USD" }} />
            <Field name="note" title="Note (e.g. 20 minutes to campus)" />
          </>
        )}
        {kind === "living" &&
          LIVING_ITEMS.map((item) => <Field key={item} name={item} title={`${item} a month`} type="number" />)}
        {kind === "opportunity" && (
          <>
            <Choice
              name="pathway_key"
              title="Goal"
              options={Object.fromEntries(pathways.map((p) => [p.key, p.label]))}
            />
            <Choice
              name="type"
              title="Type"
              options={Object.fromEntries(OPPORTUNITY_KINDS.map((k) => [k, k.replace("_", " ")]))}
            />
            <Field name="title" title="Title" required />
            <Field name="url" title="Link" type="url" required />
            <Choice name="country" title="Country" options={{ "": "Anywhere", ...COUNTRIES }} />
            <Field name="region" title="Province or region (blank = anywhere)" />
            <label className={`${label} sm:col-span-2`}>
              One-line description
              <input name="description" maxLength={280} className={input} />
            </label>
          </>
        )}
        <Field name="source_url" title="Source checked" type="url" required />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={busy}>
          Save
        </Button>
        {message && (
          <p role="status" className={message.ok ? "text-sm text-success-strong" : "text-sm text-danger-strong"}>
            {message.text}
          </p>
        )}
      </div>
    </form>
  )
}
