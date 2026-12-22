import { env } from "../config/env.js";
import { getAlertRecipients } from "./adminEmails.js";
import nodemailer from "nodemailer";
import { SUPPORT_EMAIL, SUPPORT_WHATSAPP_DIGITS, SUPPORT_WHATSAPP_DISPLAY } from "../config/site.js";

const RESEND_API_URL = "https://api.resend.com/emails";

interface OrderEmailData {
  id: string;
  packageLabel: string;
  ucAmount: number;
  price: number;
  paymentMethod: string;
  pubgUid: string;
  inGameName: string;
  email?: string;
  whatsapp?: string;
  transactionId?: string;
  createdAt: Date;
}

let smtp: nodemailer.Transporter | null = null;
function getSmtp() {
  if (!env.smtpUser || !env.smtpPass) return null;
  if (!smtp) {
    smtp = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpPort === 465,
      auth: { user: env.smtpUser, pass: env.smtpPass },
    });
  }
  return smtp;
}

/**
 * Sends one email to one or many people. Tries Resend first, and if that is missing or rejects the
 * mail (e.g. the domain is not verified) it falls back to Gmail SMTP, so a mail is not lost.
 */
export async function sendEmail(to: string | string[], subject: string, html: string): Promise<boolean> {
  const list = (Array.isArray(to) ? to : [to]).map((e) => e.trim()).filter(Boolean);
  if (list.length === 0) return false;

  if (env.resendApiKey) {
    try {
      const res = await fetch(RESEND_API_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${env.resendApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: "Epix Esports <noreply@epixesports.com>", to: list, subject, html }),
      });
      if (res.ok) return true;
      console.error("Resend API error:", res.status, await res.text());
    } catch (err) {
      console.error("Failed to send email via Resend:", err);
    }
  }

  const transport = getSmtp();
  if (transport) {
    try {
      await transport.sendMail({ from: `"Epix Esports" <${env.smtpUser}>`, to: list.join(","), subject, html });
      return true;
    } catch (err) {
      console.error("Failed to send email via SMTP:", err);
    }
  }

  if (!env.resendApiKey && !transport) console.error("No email channel configured (set RESEND_API_KEY or SMTP_USER/SMTP_PASS)");
  return false;
}

function toEmailString(email: string | null | undefined): string | undefined {
  return email && email.length > 0 ? email : undefined;
}

export async function sendOrderConfirmationEmail(to: string | null | undefined, order: OrderEmailData): Promise<boolean> {
  const recipient = toEmailString(to);
  if (!recipient) return false;

  const methodLabel = order.paymentMethod === "wallet" ? "Wallet Balance" : "Manual (JazzCash/EasyPaisa/Bank)";
  const statusLabel = order.paymentMethod === "wallet" ? "Processing" : "Pending Verification";

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1f2937; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #7c3aed 0%, #ec4899 100%); padding: 30px; border-radius: 12px 12px 0 0; text-align: center;">
        <h1 style="color: white; margin: 0; font-size: 24px;">Epix Esports</h1>
        <p style="color: rgba(255,255,255,0.9); margin: 8px 0 0;">Order Confirmation</p>
      </div>
      <div style="background: #f9fafb; padding: 30px; border-radius: 0 0 12px 12px; border: 1px solid #e5e7eb; border-top: none;">
        <p style="font-size: 16px;">Hi <strong>${order.inGameName}</strong>,</p>
        <p>Thank you for your order! We've received your purchase and here are the details:</p>
        
        <div style="background: white; border: 1px solid #e5e7eb; border-radius: 8px; padding: 20px; margin: 20px 0;">
          <h3 style="margin: 0 0 16px; color: #374151;">Order Summary</h3>
          <table style="width: 100%; border-collapse: collapse;">
            <tr><td style="padding: 8px 0; color: #6b7280;">Order ID</td><td style="padding: 8px 0; text-align: right; font-weight: 600;">${order.id}</td></tr>
            <tr><td style="padding: 8px 0; color: #6b7280;">Package</td><td style="padding: 8px 0; text-align: right;">${order.packageLabel} (${order.ucAmount} UC)</td></tr>
            <tr><td style="padding: 8px 0; color: #6b7280;">Amount</td><td style="padding: 8px 0; text-align: right; font-weight: 600; color: #7c3aed;">${order.price.toLocaleString()} PKR</td></tr>
            <tr><td style="padding: 8px 0; color: #6b7280;">Payment</td><td style="padding: 8px 0; text-align: right;">${methodLabel}</td></tr>
            <tr><td style="padding: 8px 0; color: #6b7280;">Status</td><td style="padding: 8px 0; text-align: right;"><span style="background: #fef3c7; color: #92400e; padding: 4px 8px; border-radius: 4px; font-size: 12px;">${statusLabel}</span></td></tr>
            <tr><td style="padding: 8px 0; color: #6b7280;">PUBG UID</td><td style="padding: 8px 0; text-align: right; font-weight: 600;">${order.pubgUid}</td></tr>
            <tr><td style="padding: 8px 0; color: #6b7280;">In-Game Name</td><td style="padding: 8px 0; text-align: right;">${order.inGameName}</td></tr>
            ${order.transactionId ? `<tr><td style="padding: 8px 0; color: #6b7280;">Txn ID</td><td style="padding: 8px 0; text-align: right; font-family: monospace; font-size: 12px;">${order.transactionId}</td></tr>` : ""}
            ${order.whatsapp ? `<tr><td style="padding: 8px 0; color: #6b7280;">WhatsApp</td><td style="padding: 8px 0; text-align: right; font-size: 12px;">${order.whatsapp}</td></tr>` : ""}
          </table>
        </div>

        <p style="color: #6b7280; font-size: 14px;">
          ${order.paymentMethod === "wallet" 
            ? "Your UC will be topped up shortly. You'll receive another email when it's completed."
            : "Our team will verify your payment and process the UC top-up within 30 minutes during business hours."
          }
        </p>

        <p style="color: #6b7280; font-size: 14px;">
          If you have any questions, contact us at <a href="mailto:${SUPPORT_EMAIL}" style="color: #7c3aed;">${SUPPORT_EMAIL}</a> 
          or WhatsApp <a href="https://wa.me/${SUPPORT_WHATSAPP_DIGITS}" style="color: #7c3aed;">${SUPPORT_WHATSAPP_DISPLAY}</a>.
        </p>

        <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;">
        <p style="color: #9ca3af; font-size: 12px; text-align: center;">
          Epix Esports &bull; LDA Avenue 1, Lahore, Punjab, Pakistan
        </p>
      </div>
    </body>
    </html>
  `;

  return sendEmail(recipient, `Order Confirmation - ${order.packageLabel} (${order.ucAmount} UC)`, html);
}

export async function sendAdminOrderNotificationEmail(order: OrderEmailData): Promise<boolean> {
  const adminEmail = await getAlertRecipients("order");
  if (adminEmail.length === 0) return false;

  const methodLabel = order.paymentMethod === "wallet" ? "Wallet Balance" : "Manual (JazzCash/EasyPaisa/Bank)";

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1f2937; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #dc2626 0%, #ea580c 100%); padding: 20px; border-radius: 8px 8px 0 0; text-align: center;">
        <h1 style="color: white; margin: 0; font-size: 20px;">New Shop Order</h1>
      </div>
      <div style="background: #f9fafb; padding: 20px; border-radius: 0 0 8px 8px; border: 1px solid #e5e7eb; border-top: none;">
        <div style="background: white; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; margin-bottom: 16px;">
          <p style="margin: 0 0 8px;"><strong>Order ID:</strong> ${order.id}</p>
          <p style="margin: 0 0 8px;"><strong>Package:</strong> ${order.packageLabel} (${order.ucAmount} UC)</p>
          <p style="margin: 0 0 8px;"><strong>Amount:</strong> ${order.price.toLocaleString()} PKR</p>
          <p style="margin: 0 0 8px;"><strong>Payment:</strong> ${methodLabel}</p>
          <p style="margin: 0 0 8px;"><strong>PUBG UID:</strong> ${order.pubgUid}</p>
          <p style="margin: 0 0 8px;"><strong>In-Game Name:</strong> ${order.inGameName}</p>
          ${order.email ? `<p style="margin: 0 0 8px;"><strong>Email:</strong> ${order.email}</p>` : ""}
          ${order.whatsapp ? `<p style="margin: 0 0 8px;"><strong>WhatsApp:</strong> ${order.whatsapp}</p>` : ""}
          <p style="margin: 0;"><strong>Time:</strong> ${order.createdAt.toLocaleString("en-PK", { timeZone: "Asia/Karachi" })}</p>
          ${order.transactionId ? `<p style="margin: 8px 0 0;"><strong>Txn ID:</strong> ${order.transactionId}</p>` : ""}
        </div>
        <p style="font-size: 14px; color: #6b7280;">
          ${order.paymentMethod === "wallet" 
            ? "Wallet payment - auto-deduct and process UC top-up."
            : "Manual payment - verify receipt in admin panel before processing."
          }
        </p>
        <div style="text-align: center; margin-top: 20px;">
          <a href="${env.clientUrl}/admin" style="display: inline-block; background: #7c3aed; color: white; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: 600;">Open Admin Panel</a>
        </div>
      </div>
    </body>
    </html>
  `;

  return sendEmail(adminEmail, `New Shop Order - ${order.packageLabel} (${order.ucAmount} UC)`, html);
}

export async function sendRegistrationNotificationEmail(data: {
  tournamentTitle: string;
  tournamentId: string;
  teamName: string;
  teamLogo?: string;
  whatsapp: string;
  members: Array<{ uid: string; inGameName: string; picture?: string }>;
  paymentMethod: string;
  transactionId?: string;
  registrationFee: string;
}): Promise<boolean> {
  const recipients = await getAlertRecipients("registration");

  const teamLogoHtml = data.teamLogo
    ? `<img src="${data.teamLogo}" alt="Team Logo" style="width:60px;height:60px;border-radius:8px;object-fit:cover;border:1px solid #e5e7eb;" />`
    : `<div style="width:60px;height:60px;border-radius:8px;background:#f3f4f6;border:1px solid #e5e7eb;display:flex;align-items:center;justify-content:center;color:#9ca3af;font-size:20px;">🏷</div>`;

  const membersList = data.members
    .map((m, i) => {
      const pictureHtml = m.picture
        ? `<img src="${m.picture}" alt="${m.inGameName}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;border:1px solid #e5e7eb;" />`
        : `<div style="width:36px;height:36px;border-radius:50%;background:#f3f4f6;border:1px solid #e5e7eb;display:flex;align-items:center;justify-content:center;color:#9ca3af;font-size:12px;">👤</div>`;
      return `<tr>
        <td style="padding:8px 0;">${pictureHtml}</td>
        <td style="padding:8px 0 8px 8px;">
          <span style="font-weight:600;color:#1f2937;">${m.inGameName}</span><br/>
          <span style="color:#6b7280;font-size:12px;">UID: ${m.uid}</span>
        </td>
      </tr>`;
    })
    .join("");

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1f2937; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); padding: 20px; border-radius: 8px 8px 0 0; text-align: center;">
        <h1 style="color: white; margin: 0; font-size: 20px;">New Tournament Registration</h1>
      </div>
      <div style="background: #f9fafb; padding: 20px; border-radius: 0 0 8px 8px; border: 1px solid #e5e7eb; border-top: none;">
        <div style="background: white; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; margin-bottom: 16px;">
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;">
            ${teamLogoHtml}
            <div>
              <p style="margin:0;font-size:16px;font-weight:700;">${data.teamName || "Solo"}</p>
              <p style="margin:0;color:#6b7280;font-size:13px;">${data.tournamentTitle}</p>
            </div>
          </div>
          <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 12px 0;">
          <p style="margin:0 0 4px;"><strong>Fee:</strong> ${data.registrationFee}</p>
          <p style="margin:0 0 4px;"><strong>Payment:</strong> ${data.paymentMethod === "wallet" ? "Wallet Balance" : "Manual (JazzCash/EasyPaisa)"}</p>
          ${data.transactionId ? `<p style="margin:0 0 4px;"><strong>Txn ID:</strong> ${data.transactionId}</p>` : ""}
          <p style="margin:0 0 4px;"><strong>WhatsApp:</strong> ${data.whatsapp}</p>
          <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 12px 0;">
          <table style="width: 100%; border-collapse: collapse;">
            <tr><td style="padding:6px 0;color:#6b7280;font-weight:bold;font-size:12px;">Photo</td><td style="padding:6px 0;color:#6b7280;font-weight:bold;font-size:12px;">Player</td></tr>
            ${membersList}
          </table>
        </div>
        <div style="text-align: center; margin-top: 20px;">
          <a href="${env.clientUrl}/admin" style="display: inline-block; background: #7c3aed; color: white; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: 600;">Open Admin Panel</a>
        </div>
      </div>
    </body>
    </html>
  `;

  return sendEmail(recipients, `New Registration: ${data.teamName || "Solo"} - ${data.tournamentTitle}`, html);
}

export interface TournamentNotificationData {
  title: string;
  tournamentId: string;
  startDate: string;
  endDate: string;
  registrationFee: string;
  prizePool: string;
  format: string;
  region: string;
  registrationDeadline: string;
  bannerUrl?: string;
}

export async function sendTournamentNotificationEmail(
  to: string,
  tournament: TournamentNotificationData,
): Promise<boolean> {
  const startFormatted = new Date(tournament.startDate).toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const deadlineFormatted = new Date(tournament.registrationDeadline).toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const bannerHtml = tournament.bannerUrl
    ? `<img src="${tournament.bannerUrl}" alt="${tournament.title}" style="width:100%;max-width:560px;border-radius:8px;margin:0 auto 20px;display:block;" />`
    : "";

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1f2937; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #7c3aed 0%, #ec4899 100%); padding: 30px; border-radius: 12px 12px 0 0; text-align: center;">
        <h1 style="color: white; margin: 0; font-size: 24px;">🎮 New Tournament!</h1>
        <p style="color: rgba(255,255,255,0.9); margin: 8px 0 0;">${tournament.title}</p>
      </div>
      <div style="background: #f9fafb; padding: 30px; border-radius: 0 0 12px 12px; border: 1px solid #e5e7eb; border-top: none;">
        ${bannerHtml}
        <p style="font-size: 16px;">Hey champion! 🏆</p>
        <p>A new tournament just dropped on <strong>Epix Esports</strong>. Here are the details:</p>
        
        <div style="background: white; border: 1px solid #e5e7eb; border-radius: 8px; padding: 20px; margin: 20px 0;">
          <h3 style="margin: 0 0 16px; color: #374151; font-size: 18px;">${tournament.title}</h3>
          <table style="width: 100%; border-collapse: collapse;">
            <tr>
              <td style="padding: 8px 0; color: #6b7280;">Date</td>
              <td style="padding: 8px 0; text-align: right; font-weight: 600;">${startFormatted}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #6b7280;">Format</td>
              <td style="padding: 8px 0; text-align: right; font-weight: 600;">${tournament.format.toUpperCase()}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #6b7280;">Region</td>
              <td style="padding: 8px 0; text-align: right;">${tournament.region}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #6b7280;">Prize Pool</td>
              <td style="padding: 8px 0; text-align: right; font-weight: 700; color: #7c3aed; font-size: 16px;">${tournament.prizePool}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #6b7280;">Entry Fee</td>
              <td style="padding: 8px 0; text-align: right; font-weight: 600;">${tournament.registrationFee}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #6b7280;">Registration Deadline</td>
              <td style="padding: 8px 0; text-align: right; font-weight: 600; color: #dc2626;">${deadlineFormatted}</td>
            </tr>
          </table>
        </div>

        <div style="text-align: center; margin: 24px 0;">
          <a href="${env.clientUrl}/dashboard/tournaments/${tournament.tournamentId}" style="display: inline-block; background: linear-gradient(135deg, #7c3aed 0%, #ec4899 100%); color: white; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-weight: 700; font-size: 16px;">Register Now →</a>
        </div>

        <p style="color: #6b7280; font-size: 14px;">
          Don't miss out — slots are limited! Register before the deadline.
        </p>

        <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;">
        <p style="color: #9ca3af; font-size: 12px; text-align: center;">
          Epix Esports &bull; <a href="${env.clientUrl}" style="color: #7c3aed;">Visit Website</a>
        </p>
      </div>
    </body>
    </html>
  `;

  return sendEmail(to, `🎮 New Tournament: ${tournament.title} — Register Now!`, html);
}

export interface MatchCredentialsData {
  matchTitle: string;
  map: string;
  tournamentTitle: string;
  roomId: string;
  roomPassword: string;
  matchTime: string;
  matchDate: string;
}

export function formatWhatsAppMessage(teamName: string, data: MatchCredentialsData): string {
  const dateFormatted = new Date(`${data.matchDate}T${data.matchTime || "20:00"}`).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Karachi",
  });

  return [
    `🎮 *${teamName} — MATCH IS LIVE!*`,
    ``,
    `Dear ${teamName},`,
    `Your match credentials for *${data.tournamentTitle} (${data.map})* are now live:`,
    ``,
    `🔹 *Room ID:* ${data.roomId}`,
    `🔹 *Password:* ${data.roomPassword}`,
    `🔹 *Time:* ${dateFormatted} PKT`,
    ``,
    `Join your assigned slot on time.`,
    `Wrong slot joining or misbehavior will lead to kick/ban.`,
    ``,
    `Good Luck & Have Fun! 🏆`,
  ].join("\n");
}

export async function sendMatchCredentialsEmail(
  to: string,
  teamName: string,
  data: MatchCredentialsData,
): Promise<boolean> {
  const dateFormatted = new Date(`${data.matchDate}T${data.matchTime || "20:00"}`).toLocaleString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Karachi",
  });

  const waMessage = formatWhatsAppMessage(teamName, data);
  const waLink = `https://wa.me/?text=${encodeURIComponent(waMessage)}`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1f2937; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #dc2626 0%, #ea580c 100%); padding: 30px; border-radius: 12px 12px 0 0; text-align: center;">
        <h1 style="color: white; margin: 0; font-size: 24px;">🎮 MATCH IS LIVE!</h1>
        <p style="color: rgba(255,255,255,0.9); margin: 8px 0 0;">${data.tournamentTitle}</p>
      </div>
      <div style="background: #f9fafb; padding: 30px; border-radius: 0 0 12px 12px; border: 1px solid #e5e7eb; border-top: none;">
        <p style="font-size: 16px;">Dear <strong>${teamName}</strong>,</p>
        <p>Your match credentials for <strong>${data.tournamentTitle} (${data.map})</strong> are now live:</p>
        
        <div style="background: white; border: 1px solid #e5e7eb; border-radius: 8px; padding: 20px; margin: 20px 0;">
          <h3 style="margin: 0 0 16px; color: #374151; font-size: 18px;">${data.matchTitle}</h3>
          <table style="width: 100%; border-collapse: collapse;">
            <tr>
              <td style="padding: 10px 0; color: #6b7280; font-size: 14px;">Room ID</td>
              <td style="padding: 10px 0; text-align: right; font-weight: 700; font-size: 20px; color: #7c3aed; font-family: monospace;">${data.roomId}</td>
            </tr>
            <tr>
              <td style="padding: 10px 0; color: #6b7280; font-size: 14px;">Password</td>
              <td style="padding: 10px 0; text-align: right; font-weight: 700; font-size: 20px; color: #7c3aed; font-family: monospace;">${data.roomPassword}</td>
            </tr>
            <tr>
              <td style="padding: 10px 0; color: #6b7280; font-size: 14px;">Map</td>
              <td style="padding: 10px 0; text-align: right; font-weight: 600;">${data.map}</td>
            </tr>
            <tr>
              <td style="padding: 10px 0; color: #6b7280; font-size: 14px;">Match Time</td>
              <td style="padding: 10px 0; text-align: right; font-weight: 600; color: #dc2626;">${dateFormatted} PKT</td>
            </tr>
          </table>
        </div>

        <p style="color: #6b7280; font-size: 14px;">
          Join your assigned slot on time.<br/>
          Wrong slot joining or misbehavior will lead to kick/ban.
        </p>

        <div style="text-align: center; margin: 24px 0;">
          <a href="${waLink}" target="_blank" style="display: inline-block; background: #25D366; color: white; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-weight: 700; font-size: 16px;">📱 Forward to WhatsApp</a>
        </div>

        <p style="color: #6b7280; font-size: 14px; text-align: center;">
          Good Luck &amp; Have Fun!
        </p>

        <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;">
        <p style="color: #9ca3af; font-size: 12px; text-align: center;">
          Epix Esports &bull; <a href="${env.clientUrl}" style="color: #7c3aed;">Visit Website</a>
        </p>
      </div>
    </body>
    </html>
  `;

  return sendEmail(to, `🎮 MATCH IS LIVE: ${data.tournamentTitle} (${data.map}) — Room ID: ${data.roomId}`, html);
}
