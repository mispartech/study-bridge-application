import { connection } from "next/server"

import { AfterStudyForm } from "@/components/admin/after-study-form"
import { DataTable, type Column } from "@/components/admin/data-table"
import { KpiGrid, KpiTile } from "@/components/admin/kpi-tile"
import { PageHeader } from "@/components/admin/page-header"
import { StatusBadge } from "@/components/admin/status-badge"
import { Card } from "@/components/ui/card"
import { FreshnessBadge } from "@/components/ui/freshness-badge"
import type { SearchParams } from "@/lib/admin/table"
import { requireStaff } from "@/lib/auth/staff-page"
import type { Tables } from "@/lib/db/database.types"
import { serviceClient } from "@/lib/db/service"
import { STALE_DAYS } from "@/lib/match/careers"
import { formatShort, type Currency } from "@/lib/money"

const nf = new Intl.NumberFormat("en-GB")

type Licensing = Tables<"licensing_path"> & { occupation: { code: string; title: string; country: string } }
type Market = Tables<"city_job_market"> & { occupation: { code: string; title: string } }
type Rent = Tables<"rent_area">
type Opportunity = Tables<"opportunity">

/** Licensing paths, city job markets, rent areas, living costs and opportunities: what students see after study. */
export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection()
  await requireStaff("content")
  const params = await searchParams
  const now = new Date()
  const db = serviceClient()
  const [licensing, markets, rents, opportunities, occupations, pathways, cities] = await Promise.all([
    db.from("licensing_path").select("*, occupation!inner(code, title, country)"),
    db.from("city_job_market").select("*, occupation!inner(code, title)"),
    db.from("rent_area").select("*").order("city").order("area"),
    db.from("opportunity").select("*").order("pathway_key"),
    db.from("occupation").select("id, code, title, country").order("code"),
    db.from("pathway").select("key, label").order("sort_order"),
    db.from("university").select("city").eq("is_demo", false),
  ])
  const pilotCities = new Set((cities.data ?? []).map((c) => c.city))
  const rentCities = new Set((rents.data ?? []).map((r) => r.city))
  const citiesMissingRent = [...pilotCities].filter((c) => !rentCities.has(c))

  const verified = <T extends { last_verified_at: string; source_url: string }>(): Column<T> => ({
    key: "verified",
    header: "Verified",
    sort: (r) => r.last_verified_at,
    cell: (r) => <FreshnessBadge lastVerifiedAt={r.last_verified_at} now={now} sourceUrl={r.source_url} size="sm" />,
  })
  const licensingColumns: Column<Licensing>[] = [
    {
      key: "career",
      header: "Career",
      sort: (l) => l.occupation.title,
      cell: (l) => `${l.occupation.code} ${l.occupation.title}`,
    },
    { key: "where", header: "Where", cell: (l) => l.region || l.occupation.country },
    {
      key: "licence",
      header: "Licence",
      cell: (l) => (l.regulated ? `${l.credential} (${l.regulator})` : <StatusBadge>No licence needed</StatusBadge>),
    },
    { key: "steps", header: "Steps", align: "right", cell: (l) => nf.format(l.steps.length) },
    verified<Licensing>(),
  ]
  const marketColumns: Column<Market>[] = [
    {
      key: "career",
      header: "Career",
      sort: (m) => m.occupation.title,
      cell: (m) => `${m.occupation.code} ${m.occupation.title}`,
    },
    { key: "city", header: "City", sort: (m) => m.city, cell: (m) => `${m.city}, ${m.country}` },
    { key: "outlook", header: "Outlook", cell: (m) => m.outlook },
    {
      key: "pay",
      header: "Median pay",
      align: "right",
      cell: (m) =>
        m.median_wage_minor !== null && m.wage_currency
          ? `${formatShort(BigInt(m.median_wage_minor), m.wage_currency as Currency)} / ${m.wage_period}`
          : "—",
    },
    verified<Market>(),
  ]
  const rentColumns: Column<Rent>[] = [
    { key: "city", header: "City", sort: (r) => r.city, cell: (r) => `${r.city}, ${r.country}` },
    { key: "area", header: "Area", sort: (r) => r.area, cell: (r) => r.area },
    { key: "home", header: "Home", cell: (r) => r.home_type.replace("_", " ") },
    {
      key: "rent",
      header: "Rent a month",
      align: "right",
      sort: (r) => r.rent_low_minor,
      cell: (r) =>
        `${formatShort(BigInt(r.rent_low_minor), r.currency as Currency)} to ${formatShort(BigInt(r.rent_high_minor), r.currency as Currency)}`,
    },
    verified<Rent>(),
  ]
  const opportunityColumns: Column<Opportunity>[] = [
    {
      key: "title",
      header: "Opportunity",
      sort: (o) => o.title,
      cell: (o) => (
        <a href={o.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
          {o.title}
        </a>
      ),
    },
    { key: "goal", header: "Goal", sort: (o) => o.pathway_key, cell: (o) => o.pathway_key.replace("_", " ") },
    { key: "where", header: "Where", cell: (o) => [o.country ?? "Anywhere", o.region].filter(Boolean).join(", ") },
    { key: "type", header: "Type", cell: (o) => o.kind.replace("_", " ") },
    verified<Opportunity>(),
  ]

  return (
    <>
      <PageHeader
        title="Life after study"
        description={`What students see after graduating: licensing, job markets, rent areas, living costs and opportunities for their goals. Records over ${STALE_DAYS} days old stop showing until re-verified.`}
      />
      <KpiGrid columns={3}>
        <KpiTile label="Licensing paths" value={nf.format(licensing.data?.length ?? 0)} />
        <KpiTile label="Rent areas" value={nf.format(rents.data?.length ?? 0)} detail="Target: 3 per pilot city" />
        <KpiTile
          label="Cities without rent areas"
          value={nf.format(citiesMissingRent.length)}
          detail={citiesMissingRent.slice(0, 6).join(", ") || "None"}
        />
      </KpiGrid>
      <Card className="gap-3">
        <h2 className="font-heading text-base font-bold">Add or re-verify</h2>
        <AfterStudyForm
          occupations={(occupations.data ?? []).map((o) => ({ id: o.id, label: `${o.country} ${o.code} ${o.title}` }))}
          pathways={pathways.data ?? []}
        />
      </Card>
      {(
        [
          ["Licensing paths", licensingColumns, licensing.data, "l.", "licensing-row"],
          ["Job markets", marketColumns, markets.data, "m.", "market-row"],
          ["Rent areas", rentColumns, rents.data, "r.", "rent-row"],
          ["Opportunities", opportunityColumns, opportunities.data, "o.", "opportunity-row"],
        ] as const
      ).map(([title, columns, rows, prefix, testId]) => (
        <Card key={title} className="gap-2">
          <h2 className="font-heading text-base font-bold">{title}</h2>
          <DataTable
            label={title}
            columns={columns as Column<{ id: string }>[]}
            rows={(rows ?? []) as { id: string }[]}
            rowKey={(r) => r.id}
            rowProps={() => ({ "data-testid": testId })}
            path="/admin/after-study"
            params={params}
            prefix={prefix}
            empty="Nothing recorded yet."
          />
        </Card>
      ))}
    </>
  )
}
