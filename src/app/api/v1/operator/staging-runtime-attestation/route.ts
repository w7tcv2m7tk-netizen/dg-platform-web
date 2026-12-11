import { authorizeCronRequest } from "@/lib/cron-auth";
import { attestStagingRuntime, stagingTokenMatches } from "@/lib/staging-runtime-attestation.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(request: Request) {
  if (process.env.VERCEL_ENV !== "preview" || process.env.DG_STAGING_ATTESTATION_ENABLED !== "true") {
    return Response.json({ status: "hold", code: "NOT_FOUND" }, { status: 404, headers });
  }
  if (!stagingTokenMatches(request.headers.get("x-dg-staging-attestation"), process.env.DG_STAGING_ATTESTATION_TOKEN)) {
    return Response.json({ status: "hold", code: "UNAUTHORIZED" }, { status: 401, headers });
  }
  const params = new URL(request.url).searchParams;
  try {
    const observation = await attestStagingRuntime({
      env: process.env,
      challenge: {
        nonce: params.get("nonce"), releaseIntentId: params.get("intent"),
        baselineSha256: params.get("baseline"), sha: params.get("sha"), migrationSha256: params.get("migration"),
      },
      cronRejected: !authorizeCronRequest(new Request(request.url)).ok,
      async readIdentity() {
        const { prisma } = await import("@dg/database");
        const rows = await prisma.$queryRaw<Array<{
          runtime_role: string; session_role: string; database_name: string;
          marker: string | null; restricted_role: boolean; marker_persisted: boolean;
        }>>`
          SELECT current_user::text AS runtime_role,
                 session_user::text AS session_role,
                 current_database()::text AS database_name,
                 current_setting('dg.environment', true) AS marker,
                 NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication)
                   AND NOT EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member = r.oid)
                   AND NOT has_schema_privilege(current_user, 'public', 'CREATE')
                   AND NOT has_database_privilege(current_user, current_database(), 'CREATE')
                   AS restricted_role,
                 EXISTS (
                   SELECT 1 FROM pg_db_role_setting s JOIN pg_database d ON d.oid = s.setdatabase
                   WHERE d.datname = current_database() AND s.setrole = r.oid
                     AND 'dg.environment=synthetic-staging-v1' = ANY (s.setconfig)
                 ) AS marker_persisted
          FROM pg_roles r WHERE r.rolname = current_user
        `;
        return rows[0] ?? null;
      },
      async readMigrations() {
        const { prisma } = await import("@dg/database");
        return prisma.$queryRaw<Array<{ migration_name: string; checksum: string; complete: boolean }>>`
          SELECT migration_name, checksum, finished_at IS NOT NULL AS complete
          FROM public._prisma_migrations
          WHERE rolled_back_at IS NULL
        `;
      },
    });
    return Response.json(observation, { status: observation.status === "pass" ? 200 : 503, headers });
  } catch {
    return Response.json({ status: "hold", code: "RUNTIME_IDENTITY_UNAVAILABLE" }, { status: 503, headers });
  }
}
