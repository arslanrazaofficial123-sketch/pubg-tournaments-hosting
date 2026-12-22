import dotenv from "dotenv";

dotenv.config();

export const env = {
  port: Number(process.env.PORT) || 5000,
  mongoUri:
    process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pubg-tournaments",
  clientUrl: process.env.CLIENT_URL || "http://localhost:3000",
  nodeEnv: process.env.NODE_ENV || "development",
  /* no built-in passwords: with neither the panel-saved password nor these set, nobody can log in */
  adminPassword: process.env.ADMIN_PASSWORD || "",
  partnerPassword: process.env.PARTNER_PASSWORD || "",
  jwtSecret: process.env.JWT_SECRET || "pubg_super_secret_key_123_456_789",
  smtpHost: process.env.SMTP_HOST || "smtp.gmail.com",
  smtpPort: Number(process.env.SMTP_PORT) || 465,
  smtpUser: process.env.SMTP_USER || "",
  smtpPass: process.env.SMTP_PASS || "",
  alertEmail: process.env.ALERT_EMAIL || "",
  /* extra admin / co-admin inboxes: comma, semicolon or space separated */
  adminEmails: process.env.ADMIN_EMAILS || "",
  /* web push (phone / browser notifications) - generate with: npx web-push generate-vapid-keys */
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY || "",
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY || "",
  vapidSubject: process.env.VAPID_SUBJECT || "mailto:arslanrazaofficial123@gmail.com",
  /* lets a free external pinger / Vercel cron trigger the credential sender */
  cronSecret: process.env.CRON_SECRET || "",
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  filesBaseUrl: process.env.FILES_BASE_URL || "http://127.0.0.1:8081",
  filesToken: process.env.FILES_TOKEN || "epix-local-files-token",
  resendApiKey: process.env.RESEND_API_KEY || "",
  productionUsername: process.env.PRODUCTION_USERNAME || "epixprod",
  productionPassword: process.env.PRODUCTION_PASSWORD || "epixprod",
  whatsappApiToken: process.env.WHATSAPP_API_TOKEN || "",
  whatsappPhoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || "",
  waGatewaySecret: process.env.WA_GATEWAY_SECRET || "",
  whatsappApiKey: process.env.WHATSAPP_API_KEY || "",
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME || "",
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY || "",
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET || "",
};
