import { connection, NextResponse } from "next/server"
import { z } from "zod"

import { serviceClient } from "@/lib/db/service"
import { afterStudy } from "@/lib/match/after-study"
import { bundles } from "@/lib/match/rank"
import { demoModeEnabled, loadCatalogue } from "@/lib/match/catalogue"
import { pathwayKey } from "@/lib/match/pathways"
import { failureResponse } from "@/lib/server-errors"

const goalsParam = z
  .string()
  .max(240)
  .transform((s) => s.split(",").filter(Boolean))
  .pipe(z.array(pathwayKey).max(5))

/**
 * Life after study for one programme, fetched only when a student opens that tab, so the programme page stays
 * light on slow connections. Public facts only; the student's goals arrive as pathway keys.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection()
  const { id } = await params
  const goals = goalsParam.safeParse(new URL(request.url).searchParams.get("goals") ?? "")
  if (!z.uuid().safeParse(id).success || !goals.success) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }
  try {
    const demoMode = demoModeEnabled()
    const catalogue = await loadCatalogue(demoMode)
    const bundle = bundles(catalogue, demoMode).find((b) => b.programme.id === id)
    if (!bundle) return NextResponse.json({ error: "Not found" }, { status: 404 })
    const { country, region, city } = bundle.university
    const careers = catalogue.careers
    const links = (careers?.links ?? []).filter((l) => l.programme_id === id)
    const occupationIds = links.map((l) => l.occupation_id)
    const db = serviceClient()
    const none = { data: [], error: null }
    const [licensing, markets, rents, opportunities, cityCosts] = await Promise.all([
      occupationIds.length ? db.from("licensing_path").select("*").in("occupation_id", occupationIds) : none,
      occupationIds.length
        ? db.from("city_job_market").select("*").in("occupation_id", occupationIds).eq("city", city)
        : none,
      db.from("rent_area").select("*").eq("country", country).eq("city", city),
      goals.data.length ? db.from("opportunity").select("*").in("pathway_key", goals.data).eq("active", true) : none,
      db
        .from("city_cost")
        .select("living_breakdown, currency, source_url, last_verified_at")
        .eq("country", country)
        .eq("city", city)
        .eq("is_demo", demoMode)
        .not("living_breakdown", "is", null),
    ])
    for (const res of [licensing, markets, rents, opportunities, cityCosts]) {
      if (res.error) throw new Error(res.error.message)
    }
    const view = afterStudy(
      {
        occupations: careers?.occupations ?? [],
        links,
        licensing: licensing.data ?? [],
        markets: markets.data ?? [],
        rents: rents.data ?? [],
        opportunities: opportunities.data ?? [],
        cityCosts: cityCosts.data ?? [],
      },
      { country, region, city },
      goals.data,
      new Date()
    )
    return NextResponse.json(view, { headers: { "cache-control": "public, max-age=300, stale-while-revalidate=3600" } })
  } catch (err) {
    return failureResponse(err)
  }
}
