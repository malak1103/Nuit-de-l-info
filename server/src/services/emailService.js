function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

export function emailServiceAvailable() {
  return Boolean(process.env.RESEND_API_KEY) || process.env.NODE_ENV !== "production";
}

export async function sendPasswordResetEmail({ email, name, token }) {
  const frontendUrl = new URL(process.env.FRONTEND_URL || "http://localhost:5173");
  if (process.env.NODE_ENV === "production" && frontendUrl.protocol !== "https:") {
    throw new Error("FRONTEND_URL must use HTTPS in production.");
  }
  frontendUrl.hash = `reset-password?token=${encodeURIComponent(token)}`;

  if (!process.env.RESEND_API_KEY) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("RESEND_API_KEY is required to send password reset emails.");
    }
    console.info(`[development] Password reset link for ${email}: ${frontendUrl.href}`);
    return;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || "WaveGuard <onboarding@resend.dev>",
      to: [email],
      subject: "Reset your WaveGuard password",
      html: `<p>Hello ${escapeHtml(name)},</p><p>Use this link to choose a new password. It expires in 30 minutes.</p><p><a href="${escapeHtml(frontendUrl.href)}">Reset my password</a></p><p>If you did not request this, you can ignore this email.</p>`
    }),
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) {
    const details = await response.text().catch(() => "");
    throw new Error(`Email provider returned ${response.status}: ${details.slice(0, 300)}`);
  }
}
