import axios from "axios";
import { auth } from "../lib/firebase.ts";

export const api = axios.create({
  baseURL: "/api",
  headers: {
    "Content-Type": "application/json",
  },
});

// Automatically intercept every request and append the Firebase ID Token
api.interceptors.request.use(
  async (config) => {
    const user = auth.currentUser;
    if (user) {
      try {
        const token = await user.getIdToken();
        config.headers.Authorization = `Bearer ${token}`;
      } catch (err) {
        console.error("Error retrieving ID token:", err);
      }
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);
