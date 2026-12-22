import { canSendMail } from "./utils/adminEmails.js";
import { createApp } from "./app.js";
import { connectDatabase } from "./config/database.js";
import { env } from "./config/env.js";
import { sendErrorAlert } from "./services/emailService.js";
import { UserModel } from "./models/User.js";
import { startMatchCredentialsScheduler } from "./services/matchCredentialsService.js";

let lastAlertAt = 0;
const ALERT_COOLDOWN_MS = 60_000;

function canSendAlert(): boolean {
  const now = Date.now();
  if (now - lastAlertAt < ALERT_COOLDOWN_MS) return false;
  lastAlertAt = now;
  return true;
}

function reportUnhandled(source: string, error: unknown) {
  if (!canSendMail() || !canSendAlert()) return;
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack : undefined;
  console.error(`[${source}]`, error);
  sendErrorAlert({
    source,
    message,
    stack,
    url: "server process",
    statusCode: 500,
  }).catch((emailErr) => {
    console.error("Failed to send error alert email:", emailErr);
  });
}

process.on("unhandledRejection", (reason) => {
  reportUnhandled("Backend / Unhandled Rejection", reason);
});

process.on("uncaughtException", (error) => {
  reportUnhandled("Backend / Uncaught Exception", error);
});

/** Tells (in the log, never the secret itself) which security settings are missing on this server. */
function warnAboutDefaults() {
  const warn = (msg: string) => console.warn(`[security] ${msg}`);
  if (!process.env.JWT_SECRET) warn("JWT_SECRET is not set: the built-in login-token key is used. Set a long random JWT_SECRET.");
  if (!process.env.PRODUCTION_PASSWORD) warn("PRODUCTION_PASSWORD is not set: the production desk uses its built-in password. Set PRODUCTION_USERNAME / PRODUCTION_PASSWORD.");
  if (!process.env.ADMIN_PASSWORD) warn("ADMIN_PASSWORD is not set: admin login only works if a password was saved from the panel earlier.");
}

async function bootstrap() {
  warnAboutDefaults();
  try {
    await connectDatabase();
    const indexes = await UserModel.collection.indexes();
    for (const idx of indexes) {
      const keys = Object.keys(idx.key);
      if (idx.unique && (keys.includes("inGameName") || keys.includes("whatsapp"))) {
        await UserModel.collection.dropIndex(idx.name!);
        console.log(`Dropped unique index: ${idx.name}`);
      }
    }
  } catch (error) {
    reportUnhandled("Backend / Database Connection", error);
    throw error;
  }

  const app = createApp();

  app.listen(env.port, () => {
    console.log(`API server running on http://localhost:${env.port}`);
  });

  /* room ID + password go out by themselves the moment a match's reveal time passes */
  startMatchCredentialsScheduler();
}

bootstrap().catch((error) => {
  reportUnhandled("Backend / Startup", error);
  console.error("Failed to start server:", error);
  process.exit(1);
});