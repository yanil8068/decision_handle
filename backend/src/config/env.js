import "dotenv/config";

const VALID_MOCK_MODES = ["accept", "fail", "timeout"];

function parsePositiveInt(value, fallback, name) {
  if (value === undefined || value === "") return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid positive integer for environment variable ${name}: "${value}"`);
  }
  return parsed;
}

function requireUrl(name) {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  try {
    new URL(value);
  } catch {
    throw new Error(`Environment variable ${name} must be a valid URL`);
  }
  return value.trim();
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !databaseUrl.trim()) {
  throw new Error("Missing required environment variable: DATABASE_URL");
}

const mockWebhookMode = (process.env.MOCK_WEBHOOK_MODE || "accept").trim().toLowerCase();
if (!VALID_MOCK_MODES.includes(mockWebhookMode)) {
  throw new Error(
    `Invalid MOCK_WEBHOOK_MODE "${mockWebhookMode}". Expected one of: ${VALID_MOCK_MODES.join(", ")}`
  );
}

export const env = {
  PORT: parsePositiveInt(process.env.PORT, 4000, "PORT"),
  CORS_ORIGIN: (process.env.CORS_ORIGIN || "http://localhost:5173").trim(),
  DATABASE_URL: databaseUrl.trim(),
  WEBHOOK_URL: requireUrl("WEBHOOK_URL"),
  WEBHOOK_TIMEOUT_MS: parsePositiveInt(process.env.WEBHOOK_TIMEOUT_MS, 5000, "WEBHOOK_TIMEOUT_MS"),
  MOCK_WEBHOOK_MODE: mockWebhookMode,
  MOCK_WEBHOOK_TIMEOUT_DELAY_MS: parsePositiveInt(
    process.env.MOCK_WEBHOOK_TIMEOUT_DELAY_MS,
    6000,
    "MOCK_WEBHOOK_TIMEOUT_DELAY_MS"
  ),
};
