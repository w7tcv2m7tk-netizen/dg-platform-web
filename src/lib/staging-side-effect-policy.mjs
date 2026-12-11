export const STAGING = Object.freeze({
  projectName: "dg-platform-staging",
  neonProjectId: "misty-smoke-15171208",
  branchId: "br-spring-river-a7tts6ek",
  endpointId: "ep-nameless-poetry-a7006jgc",
  database: "neondb",
  role: "dg_staging_runtime",
});

const payoutAndOutbound = [
  "STRIPE_SECRET_KEY", "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_CONNECT_ENABLED",
  "RESEND_API_KEY", "SENDGRID_API_KEY", "POSTMARK_SERVER_TOKEN", "SMTP_URL", "SMTP_USER", "SMTP_PASSWORD",
  "TWILIO_AUTH_TOKEN", "TWILIO_ACCOUNT_SID", "TELNYX_API_KEY",
];
const pathname = `/${STAGING.database}`;
const endpointSuffix = ".ap-southeast-2.aws.neon.tech";

function inspectConnection(url) {
  try {
    const connection = new URL(url);
    const allowedOptions = [...connection.searchParams.keys()].every((name) =>
      ["sslmode", "channel_binding", "connect_timeout", "pool_timeout", "connection_limit", "pgbouncer"].includes(name)
    );
    return ["postgresql:", "postgres:"].includes(connection.protocol) && !connection.port &&
      connection.username === STAGING.role && connection.pathname === pathname &&
      [STAGING.endpointId, `${STAGING.endpointId}-pooler`].some((host) => connection.hostname === host + endpointSuffix) &&
      allowedOptions && connection.searchParams.getAll("sslmode").length === 1 && connection.searchParams.get("sslmode") === "require";
  } catch {
    return false;
  }
}


export function isDedicatedStagingPreview(env) {
  return env.VERCEL_ENV === "preview" && (env.DG_STAGING_ATTESTATION_ENABLED === "true" ||
    Boolean(env.DG_STAGING_PROJECT_ID && env.VERCEL_PROJECT_ID === env.DG_STAGING_PROJECT_ID));
}

export function stagingEnvironmentIssue(env) {
  if (!/^prj_[a-zA-Z0-9]+$/.test(env.DG_STAGING_PROJECT_ID ?? "") || env.DG_STAGING_PROJECT_ID !== env.VERCEL_PROJECT_ID) {
    return "STAGING_PROJECT_PIN_MISMATCH";
  }
  if (!inspectConnection(env.DATABASE_URL) ||
    ["DATABASE_URL_UNPOOLED", "DIRECT_URL", "POSTGRES_URL", "POSTGRES_URL_NON_POOLING", "SHADOW_DATABASE_URL"].some((name) => env[name])) {
    return "DATABASE_CONNECTION_UNVERIFIED";
  }
  if (payoutAndOutbound.some((name) => env[name]?.trim())) return "PAYMENT_OR_OUTBOUND_CREDENTIAL_PRESENT";
  if (env.CRON_SECRET?.trim()) return "AUTOMATION_NOT_DENIED";
  return null;
}
