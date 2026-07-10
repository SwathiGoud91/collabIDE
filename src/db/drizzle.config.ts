import { defineConfig } from "drizzle-kit";
import * as dotenv from "dotenv";

// Load environment variables from .env file
dotenv.config();

const connectionString = process.env.DATABASE_URL || process.env.SQL_DATABASE_URL;

const config: any = {
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  schemaFilter: ["public"],
  verbose: true,
};

if (connectionString) {
  const useSsl = connectionString.includes("render.com") || process.env.NODE_ENV === "production";
  config.dbCredentials = {
    url: connectionString,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
  };
} else {
  const sqlHost = process.env.SQL_HOST;
  const sqlDbName = process.env.SQL_DB_NAME;
  const user = process.env.SQL_ADMIN_USER || process.env.SQL_USER;
  const password = process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD;

  if (sqlHost && sqlDbName && user && password) {
    config.dbCredentials = {
      host: sqlHost,
      user: user,
      password: password,
      database: sqlDbName,
      ssl: false,
    };
  } else {
    // Graceful fallback for build/lint steps when no database URL or host is set
    config.dbCredentials = {
      host: "localhost",
      user: "postgres",
      password: "postgres",
      database: "postgres",
      ssl: false,
    };
  }
}

export default defineConfig(config);
