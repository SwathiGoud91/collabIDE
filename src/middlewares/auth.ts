import { Request, Response, NextFunction } from "express";
import { adminAuth } from "../lib/firebase-admin.ts";
import { getOrCreateUser } from "../db/users.ts";

export interface AuthUser {
  id: number; // PostgreSQL internal user ID
  uid: string; // Firebase Auth UID
  email: string;
  name: string | null;
  photoUrl: string | null;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized: Missing or malformed authorization token",
    });
  }

  const token = authHeader.split("Bearer ")[1];
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    
    // Sync with PostgreSQL database
    const dbUser = await getOrCreateUser(
      decodedToken.uid,
      decodedToken.email || "",
      decodedToken.name || (decodedToken.email ? decodedToken.email.split("@")[0] : "User"),
      decodedToken.picture
    );

    req.user = {
      id: dbUser.id,
      uid: dbUser.uid,
      email: dbUser.email,
      name: dbUser.name,
      photoUrl: dbUser.photoUrl,
    };

    next();
  } catch (error) {
    console.error("Error verifying Firebase ID token:", error);
    return res.status(401).json({
      success: false,
      message: "Unauthorized: Invalid or expired token",
    });
  }
};
