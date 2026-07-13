import nodemailer from "nodemailer";
import { marked } from "marked";
import { db } from "../db.js";

// Local stand-in for Amazon SES. With SMTP_* configured, emails are really
// sent; otherwise they are recorded in the outbox with status 'simulated'
// so the full flow can be exercised locally.
const smtpConfigured = Boolean(process.env.SMTP_HOST);

const transporter = smtpConfigured
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === "true",
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    })
  : null;

export const emailProvider = smtpConfigured ? `smtp:${process.env.SMTP_HOST}` : "simulated";

export async function sendVisitEmail({ visitId, toEmail, toName, subject, bodyMarkdown }) {
  let status = "simulated";
  if (transporter) {
    await transporter.sendMail({
      from: process.env.SMTP_FROM || "CareBrief <no-reply@carebrief.local>",
      to: toEmail,
      subject,
      html: marked.parse(bodyMarkdown),
    });
    status = "sent";
  }
  const info = db
    .prepare(
      "INSERT INTO emails (visit_id, to_email, to_name, subject, body_markdown, status) VALUES (?, ?, ?, ?, ?, ?)"
    )
    .run(visitId, toEmail, toName || null, subject, bodyMarkdown, status);
  return db.prepare("SELECT * FROM emails WHERE id = ?").get(info.lastInsertRowid);
}
