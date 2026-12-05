import { NextResponse } from "next/server"

import { audit } from "@/lib/activity/audit"
import { afterStudyInput, minor } from "@/lib/admin/after-study"
import { staffFromRequest } from "@/lib/auth/admin"
import { serviceClient } from "@/lib/db/service"
import { failureResponse } from "@/lib/server-errors"

/** The form field that picks the record type isn't a column. */
function withoutKind<T extends { kind: string }>(value: T): Omit<T, "kind"> {
  const { kind, ...rest } = value
  void kind
  return rest
}

/** Adds or re-verifies one life-after-study record. Content staff; every save audited with before and after. */
export async function POST(request: Request) {
  const { user, denied } = await staffFromRequest("content")
  if (denied) return denied
  const parsed = afterStudyInput.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the form" }, { status: 400 })
  }
  const input = parsed.data
  const stamp = { last_verified_at: new Date().toISOString(), confidence: "official" as const }
  const db = serviceClient()
  try {
    let table = ""
    let before: unknown = null
    let result: { data: { id: string } | null; error: { message: string } | null }
    if (input.kind === "licensing") {
      table = "licensing_path"
      const { typical_cost, ...rest } = withoutKind(input)
      before = (
        await db
          .from("licensing_path")
          .select("*")
          .match({ occupation_id: rest.occupation_id, region: rest.region })
          .maybeSingle()
      ).data
      result = await db
        .from("licensing_path")
        .upsert(
          { ...rest, typical_cost_minor: typical_cost === null ? null : minor(typical_cost), ...stamp },
          { onConflict: "occupation_id,region" }
        )
        .select("id")
        .single()
    } else if (input.kind === "market") {
      table = "city_job_market"
      const { median_wage, ...rest } = withoutKind(input)
      before = (
        await db
          .from("city_job_market")
          .select("*")
          .match({ occupation_id: rest.occupation_id, country: rest.country, city: rest.city })
          .maybeSingle()
      ).data
      result = await db
        .from("city_job_market")
        .upsert(
          { ...rest, median_wage_minor: median_wage === null ? null : minor(median_wage), ...stamp },
          { onConflict: "occupation_id,country,city" }
        )
        .select("id")
        .single()
    } else if (input.kind === "rent") {
      table = "rent_area"
      const { rent_low, rent_high, ...rest } = withoutKind(input)
      before = (
        await db
          .from("rent_area")
          .select("*")
          .match({ country: rest.country, city: rest.city, area: rest.area, home_type: rest.home_type })
          .maybeSingle()
      ).data
      result = await db
        .from("rent_area")
        .upsert(
          { ...rest, rent_low_minor: minor(rent_low), rent_high_minor: minor(rent_high), ...stamp },
          { onConflict: "country,city,area,home_type" }
        )
        .select("id")
        .single()
    } else if (input.kind === "opportunity") {
      table = "opportunity"
      const { id, type, ...rest } = withoutKind(input)
      const row = { ...rest, kind: type, ...stamp }
      if (id) {
        before = (await db.from("opportunity").select("*").eq("id", id).maybeSingle()).data
        if (!before) return NextResponse.json({ error: "Not found" }, { status: 404 })
        result = await db.from("opportunity").update(row).eq("id", id).select("id").single()
      } else {
        result = await db.from("opportunity").insert(row).select("id").single()
      }
    } else {
      table = "city_cost"
      const lines = Object.fromEntries(Object.entries(input.lines).map(([k, v]) => [k, minor(v)]))
      const { data: rows } = await db
        .from("city_cost")
        .select("id, living_breakdown")
        .match({ country: input.country, city: input.city, is_demo: false })
      if (!rows?.length) {
        return NextResponse.json({ error: "There are no approved city costs for that city yet" }, { status: 422 })
      }
      before = rows
      const updated = await db
        .from("city_cost")
        .update({ living_breakdown: lines, source_url: input.source_url, last_verified_at: stamp.last_verified_at })
        .match({ country: input.country, city: input.city, is_demo: false })
        .select("id")
      result = { data: updated.data?.[0] ?? null, error: updated.error }
    }
    if (result.error || !result.data) {
      return NextResponse.json({ error: result.error?.message ?? "That didn't save" }, { status: 422 })
    }
    await audit(user, "after_study_data_changed", { targetType: table, targetId: result.data.id, before, after: input })
    return NextResponse.json({ ok: true, id: result.data.id })
  } catch (err) {
    return failureResponse(err)
  }
}
