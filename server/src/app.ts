import express, { Application } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { env } from "./config/env";
import apiRouter from "./routes";
import { notFoundHandler } from "./middleware/notFoundHandler";
import { errorHandler } from "./middleware/errorHandler";
import { verifyOrigin, extractCanonicalOrigin } from "./middleware/csrf.middleware";

const app: Application = express();

// Render reverse proxy topology: Render terminates TLS at its load balancer / reverse proxy
// and forwards HTTP traffic to the application container.
// Trusting exactly 1 hop allows Express to derive the legitimate client IP from X-Forwarded-For
// without allowing clients to spoof upstream proxy hops.
app.set("trust proxy", 1);

const allowedClientOrigin = extractCanonicalOrigin(env.CLIENT_URL) || env.CLIENT_URL;

app.use(
  cors({
    origin: allowedClientOrigin,
    credentials: true,
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// CSRF Origin verification for state-changing requests
app.use(verifyOrigin);

// API routes
app.use("/api", apiRouter);

// Centralized 404 handler
app.use(notFoundHandler);

// Centralized error handler
app.use(errorHandler);

export default app;
