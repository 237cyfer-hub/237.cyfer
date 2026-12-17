import "server-only";

export async function sendTransactionalEmail(input: { to: string; subject: string; text: string }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from || from.length > 254 || input.to.length > 254) return false;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(8_000),
      headers: { "content-type": "application/json", authorization: "Bearer " + apiKey },
      body: JSON.stringify({ from, to: [input.to], subject: input.subject.replace(/[\r\n]/g, " ").slice(0, 180), text: input.text.slice(0, 8_000) }),
    });
    return response.ok;
  } catch (error) {
    console.error("transactional_email_delivery_failed", { reason: error instanceof Error ? error.name : "unknown" });
    return false;
  }
}
