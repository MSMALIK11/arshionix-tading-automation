const SENDPULSE_TOKEN_URL = "https://api.sendpulse.com/oauth/access_token";
const SENDPULSE_EMAIL_URL = "https://api.sendpulse.com/smtp/emails";

export type SendPulseCredentials = {
  clientId: string;
  clientSecret: string;
};

export type SendPulseEmail = {
  from: { name: string; email: string };
  to: { name?: string; email: string }[];
  subject: string;
  html: string;
  text?: string;
};

async function getAccessToken(creds: SendPulseCredentials): Promise<string> {
  const res = await fetch(SENDPULSE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "client_credentials",
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as { access_token?: string; message?: string };
  if (!res.ok || !data.access_token) {
    throw new Error(data.message ?? `SendPulse auth failed (${res.status})`);
  }
  return data.access_token;
}

export async function sendSendPulseEmail(creds: SendPulseCredentials, email: SendPulseEmail): Promise<void> {
  const token = await getAccessToken(creds);
  const res = await fetch(SENDPULSE_EMAIL_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: {
        subject: email.subject,
        html: Buffer.from(email.html, "utf8").toString("base64"),
        text: email.text,
        from: email.from,
        to: email.to.map((to) => ({ name: to.name ?? to.email, email: to.email })),
      },
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`SendPulse send failed (${res.status}): ${text.slice(0, 250)}`);
  }
}
