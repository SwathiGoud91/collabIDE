import { eq } from "drizzle-orm";
import { db } from "./index.ts";
import { users } from "./schema.ts";

export async function getOrCreateUser(
  uid: string,
  email: string,
  name?: string,
  photoUrl?: string
) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        name: name || null,
        photoUrl: photoUrl || null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          name: name || null,
          photoUrl: photoUrl || null,
        },
      })
      .returning();

    return result[0];
  } catch (error: any) {
    console.error("Database user upsert failed:", error);

    // If it's a connection refused / timeout error, do not attempt fallback query
    const isConnError = 
      error.code === "ECONNREFUSED" || 
      error.message?.includes("ECONNREFUSED") ||
      error.message?.includes("timeout") ||
      error.message?.includes("Pool is closed");

    if (isConnError) {
      throw error;
    }

    // If there is any concurrency conflict, try a simple select fallback
    try {
      const existing = await db
        .select()
        .from(users)
        .where(eq(users.uid, uid))
        .limit(1);
      if (existing.length > 0) {
        return existing[0];
      }
    } catch (selErr) {
      console.error("Database user select fallback failed:", selErr);
    }
    throw new Error("Failed to get or create user record.", { cause: error });
  }
}
