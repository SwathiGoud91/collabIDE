import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema.ts";

const { Pool } = pg;

// Dynamic in-memory database store
const store: Record<string, any[]> = {
  users: [],
  workspaces: [],
  workspace_members: [],
  boards: [],
  lists: [],
  cards: [],
  comments: [],
  activities: [],
  notifications: [],
  attachments: [],
  folders: [],
  files: [],
  file_comments: [],
  version_histories: [],
  project_chats: []
};

const ids: Record<string, number> = {
  users: 1,
  workspaces: 1,
  workspace_members: 1,
  boards: 1,
  lists: 1,
  cards: 1,
  comments: 1,
  activities: 1,
  notifications: 1,
  attachments: 1,
  folders: 1,
  files: 1,
  file_comments: 1,
  version_histories: 1,
  project_chats: 1
};

// Simple SQL parser and executor for the in-memory fallback
function executeInMemoryQuery(sql: string, params: any[]): { rows: any[]; rowCount: number } {
  const sqlLower = sql.toLowerCase().trim();

  // 1. Transaction controls
  if (sqlLower.startsWith("begin") || sqlLower.startsWith("commit") || sqlLower.startsWith("rollback")) {
    return { rows: [], rowCount: 0 };
  }

  // 2. Identify Table Name
  const matchTable = sql.match(/(?:from|insert\s+into|update|delete\s+from)\s+"?([a-zA-Z0-9_]+)"?/i);
  const tableName = matchTable ? matchTable[1] : null;

  if (!tableName || !store[tableName]) {
    console.warn(`[MockDB] Table "${tableName}" not supported or parsed. Query: ${sql}`);
    return { rows: [], rowCount: 0 };
  }

  // 3. Handle INSERT
  if (sqlLower.startsWith("insert")) {
    const colsMatch = sql.match(/insert\s+into\s+"?[a-zA-Z0-9_]+"?\s*\(([^)]+)\)/i);
    const columns = colsMatch ? colsMatch[1].split(',').map(s => s.replace(/["\s]/g, '')) : [];
    
    const valPlaceholderMatch = sql.match(/values\s*\(([^)]+)\)/i);
    const placeholders = valPlaceholderMatch ? valPlaceholderMatch[1].split(',').map(s => s.trim()) : [];

    const row: Record<string, any> = {
      id: ids[tableName]++,
      created_at: new Date(),
      updated_at: new Date()
    };

    // Apply some table-specific defaults
    if (tableName === "cards") {
      row.priority = "medium";
    } else if (tableName === "folders") {
      row.parent_id = null;
    } else if (tableName === "files") {
      row.content = "";
      row.language = "javascript";
    } else if (tableName === "notifications") {
      row.is_read = false;
    }

    columns.forEach((col, idx) => {
      const placeholder = placeholders[idx];
      if (placeholder && placeholder.startsWith("$")) {
        const pIdx = parseInt(placeholder.slice(1)) - 1;
        row[col] = params[pIdx];
      } else if (placeholder && placeholder !== "default") {
        row[col] = placeholder.replace(/['"]/g, '');
      }
    });

    // Check ON CONFLICT
    if (sqlLower.includes("on conflict")) {
      const conflictColMatch = sql.match(/on\s+conflict\s*\(\s*"([^"]+)"\s*\)/i);
      if (conflictColMatch) {
        const conflictCol = conflictColMatch[1];
        const existingIdx = store[tableName].findIndex(r => r[conflictCol] === row[conflictCol]);
        if (existingIdx !== -1) {
          // Do update
          const setPartMatch = sql.match(/do\s+update\s+set\s+([\s\S]+?)(?:returning|$)/i);
          if (setPartMatch) {
            const setPairs = setPartMatch[1].split(',').map(s => s.trim());
            setPairs.forEach(pair => {
              const m = pair.match(/"?([a-zA-Z0-9_]+)"?\s*=\s*(.+)/);
              if (m) {
                const field = m[1];
                const valStr = m[2].trim();
                if (valStr.startsWith("$")) {
                  const pIdx = parseInt(valStr.slice(1)) - 1;
                  store[tableName][existingIdx][field] = params[pIdx];
                } else if (valStr !== "default") {
                  store[tableName][existingIdx][field] = valStr.replace(/['"]/g, '');
                }
              }
            });
          }
          store[tableName][existingIdx].updated_at = new Date();
          return { rows: [store[tableName][existingIdx]], rowCount: 1 };
        }
      }
    }

    store[tableName].push(row);
    return { rows: [row], rowCount: 1 };
  }

  // 4. Handle UPDATE
  if (sqlLower.startsWith("update")) {
    const setPartMatch = sql.match(/set\s+([\s\S]+?)\s+where/i);
    if (setPartMatch) {
      const setPairs = setPartMatch[1].split(',').map(s => s.trim());
      
      const whereMatch = sql.match(/where\s+([\s\S]+?)(?:returning|$)/i);
      let targetItems = [...store[tableName]];
      if (whereMatch) {
        const whereClause = whereMatch[1];
        const conditions = whereClause.split(/\s+and\s+/i);
        for (const cond of conditions) {
          const eqMatch = cond.match(/(?:"?[a-zA-Z0-9_]+"?"?\.)?"?([a-zA-Z0-9_]+)"?\s*=\s*\$(\d+)/i);
          if (eqMatch) {
            const field = eqMatch[1];
            const pIdx = parseInt(eqMatch[2]) - 1;
            const targetVal = params[pIdx];
            targetItems = targetItems.filter(r => r[field] == targetVal);
          }
        }
      }

      const updatedRows: any[] = [];
      targetItems.forEach(item => {
        setPairs.forEach(pair => {
          const m = pair.match(/"?([a-zA-Z0-9_]+)"?\s*=\s*(.+)/);
          if (m) {
            const field = m[1];
            const valStr = m[2].trim();
            if (valStr.startsWith("$")) {
              const pIdx = parseInt(valStr.slice(1)) - 1;
              item[field] = params[pIdx];
            } else if (valStr !== "default") {
              item[field] = valStr.replace(/['"]/g, '');
            }
          }
        });
        item.updated_at = new Date();
        updatedRows.push(item);
      });

      return { rows: updatedRows, rowCount: updatedRows.length };
    }
  }

  // 5. Handle DELETE
  if (sqlLower.startsWith("delete")) {
    const whereMatch = sql.match(/where\s+([\s\S]+?)(?:returning|$)/i);
    let targetItems = [...store[tableName]];
    if (whereMatch) {
      const whereClause = whereMatch[1];
      const conditions = whereClause.split(/\s+and\s+/i);
      for (const cond of conditions) {
        const eqMatch = cond.match(/(?:"?[a-zA-Z0-9_]+"?"?\.)?"?([a-zA-Z0-9_]+)"?\s*=\s*\$(\d+)/i);
        if (eqMatch) {
          const field = eqMatch[1];
          const pIdx = parseInt(eqMatch[2]) - 1;
          const targetVal = params[pIdx];
          targetItems = targetItems.filter(r => r[field] == targetVal);
        }
      }
    }

    store[tableName] = store[tableName].filter(r => !targetItems.includes(r));
    return { rows: targetItems, rowCount: targetItems.length };
  }

  // 6. Handle SELECT
  let filtered = [...store[tableName]];

  const whereMatch = sql.match(/where\s+([\s\S]+?)(?:order\s+by|limit|offset|returning|$)/i);
  if (whereMatch) {
    const whereClause = whereMatch[1];
    const conditions = whereClause.split(/\s+and\s+/i);
    for (const cond of conditions) {
      // equal pattern
      const eqMatch = cond.match(/(?:"?[a-zA-Z0-9_]+"?"?\.)?"?([a-zA-Z0-9_]+)"?\s*=\s*\$(\d+)/i);
      if (eqMatch) {
        const field = eqMatch[1];
        const pIdx = parseInt(eqMatch[2]) - 1;
        const targetVal = params[pIdx];
        filtered = filtered.filter(r => r[field] == targetVal);
        continue;
      }

      // in array pattern
      const inMatch = cond.match(/(?:"?[a-zA-Z0-9_]+"?"?\.)?"?([a-zA-Z0-9_]+)"?\s+in\s+\(([^)]+)\)/i);
      if (inMatch) {
        const field = inMatch[1];
        const placeholders = inMatch[2].split(',').map(s => s.trim());
        const targetVals = placeholders.map(p => {
          if (p.startsWith("$")) {
            return params[parseInt(p.slice(1)) - 1];
          }
          return p.replace(/['"]/g, '');
        });
        filtered = filtered.filter(r => targetVals.includes(r[field]));
        continue;
      }

      // like pattern
      const likeMatch = cond.match(/(?:"?[a-zA-Z0-9_]+"?"?\.)?"?([a-zA-Z0-9_]+)"?\s+like\s+\$(\d+)/i);
      if (likeMatch) {
        const field = likeMatch[1];
        const pIdx = parseInt(likeMatch[2]) - 1;
        const targetVal = params[pIdx]?.toString().replace(/%/g, '').toLowerCase() || "";
        filtered = filtered.filter(r => r[field]?.toString().toLowerCase().includes(targetVal));
        continue;
      }
    }
  }

  // Sort
  const orderMatch = sql.match(/order\s+by\s+([\s\S]+?)(?:limit|offset|$)/i);
  if (orderMatch) {
    const orderClause = orderMatch[1].trim();
    const descMatch = orderClause.match(/"?([a-zA-Z0-9_]+)"?\s+desc/i);
    const ascMatch = orderClause.match(/"?([a-zA-Z0-9_]+)"?\s+asc/i);
    if (descMatch) {
      const field = descMatch[1];
      filtered.sort((a, b) => (b[field] > a[field] ? 1 : b[field] < a[field] ? -1 : 0));
    } else if (ascMatch) {
      const field = ascMatch[1];
      filtered.sort((a, b) => (a[field] > b[field] ? 1 : a[field] < b[field] ? -1 : 0));
    }
  }

  // Limit
  const limitMatch = sql.match(/limit\s+(\d+|\$\d+)/i);
  if (limitMatch) {
    let limitVal = 100;
    if (limitMatch[1].startsWith("$")) {
      limitVal = params[parseInt(limitMatch[1].slice(1)) - 1];
    } else {
      limitVal = parseInt(limitMatch[1]);
    }
    filtered = filtered.slice(0, limitVal);
  }

  return { rows: filtered, rowCount: filtered.length };
}

class SmartPool {
  private pool: any;
  private useFallback: boolean = false;
  private listeners: Record<string, Function[]> = {};

  constructor() {
    this.initPool();
  }

  private initPool() {
    const connectionString = process.env.DATABASE_URL || process.env.SQL_DATABASE_URL;
    const host = process.env.SQL_HOST;

    if (!connectionString && !host) {
      console.warn("⚠️ No SQL connection parameters configured in environment variables. Activating in-memory database fallback.");
      this.useFallback = true;
      return;
    }

    try {
      if (connectionString) {
        const useSsl = connectionString.includes("render.com") || process.env.NODE_ENV === "production";
        this.pool = new Pool({
          connectionString,
          ssl: useSsl ? { rejectUnauthorized: false } : undefined,
          connectionTimeoutMillis: 5000, // Fail fast to activate fallback
        });
      } else {
        const useSsl = host?.includes("render.com") || process.env.NODE_ENV === "production";
        this.pool = new Pool({
          host,
          user: process.env.SQL_USER,
          password: process.env.SQL_PASSWORD,
          database: process.env.SQL_DB_NAME,
          port: process.env.SQL_PORT ? parseInt(process.env.SQL_PORT) : 5432,
          ssl: useSsl ? { rejectUnauthorized: false } : undefined,
          connectionTimeoutMillis: 5000,
        });
      }

      this.pool.on("error", (err: any) => {
        console.error("Unexpected error on idle SQL pool client:", err);
        if (err.code === "ECONNREFUSED" || err.message?.includes("connect")) {
          this.useFallback = true;
        }
      });
    } catch (e) {
      console.error("Failed to initialize database pool:", e);
      this.useFallback = true;
    }
  }

  on(event: string, callback: Function) {
    if (!this.listeners[event]) {
      this.listeners[event] = [];
    }
    this.listeners[event].push(callback);
    if (this.pool && !this.useFallback) {
      this.pool.on(event, callback);
    }
    return this;
  }

  async connect() {
    if (this.useFallback) {
      return {
        query: async (sqlObj: any, val?: any[]) => {
          const sql = typeof sqlObj === "string" ? sqlObj : sqlObj.text;
          const params = val || sqlObj.values || [];
          return executeInMemoryQuery(sql, params);
        },
        release: () => {},
      };
    }
    try {
      return await this.pool.connect();
    } catch (err: any) {
      console.warn("⚠️ SQL connection failed. Falling back to in-memory database:", err.message);
      this.useFallback = true;
      return {
        query: async (sqlObj: any, val?: any[]) => {
          const sql = typeof sqlObj === "string" ? sqlObj : sqlObj.text;
          const params = val || sqlObj.values || [];
          return executeInMemoryQuery(sql, params);
        },
        release: () => {},
      };
    }
  }

  async query(sqlObj: any, val?: any[]) {
    const sql = typeof sqlObj === "string" ? sqlObj : sqlObj.text;
    const params = val || sqlObj.values || [];

    if (this.useFallback) {
      return executeInMemoryQuery(sql, params);
    }

    try {
      return await this.pool.query(sqlObj, val);
    } catch (err: any) {
      if (err.code === "ECONNREFUSED" || err.message?.includes("connect") || err.message?.includes("timeout")) {
        console.warn("⚠️ SQL connection refused or timed out. Falling back to in-memory database for query:", err.message);
        this.useFallback = true;
        return executeInMemoryQuery(sql, params);
      }
      throw err;
    }
  }
}

const pool = new SmartPool();

export const db = drizzle(pool as any, { schema });
export type DbType = typeof db;

export function isDbOnline() {
  return !(pool as any).useFallback;
}
