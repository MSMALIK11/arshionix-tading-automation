import type { HydratedDocument, Types } from "mongoose";
import { sendResendEmail } from "@/lib/alerts/resend";
import { writeAppLog } from "@/lib/logging/app-log";
import { TradeAlertSettings } from "@/models/TradeAlertSettings";
import type { TradeDoc } from "@/models/Trade";

export type TradeAlertEvent = "open" | "close";

function money(value: unknown): string {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(4) : "n/a";
}

function userIdString(userId: Types.ObjectId | string): string {
  return typeof userId === "string" ? userId : userId.toString();
}

function tradeSubject(event: TradeAlertEvent, trade: HydratedDocument<TradeDoc>): string {
  const action = event === "open" ? "Trade opened" : "Trade closed";
  return `${action}: ${trade.symbol} ${String(trade.side).toUpperCase()}`;
}

function tradeHtml(event: TradeAlertEvent, trade: HydratedDocument<TradeDoc>): string {
  const rows = [
    ["Symbol", trade.symbol],
    ["Side", String(trade.side).toUpperCase()],
    ["Mode", trade.paper === false ? "Live" : "Paper"],
    ["Status", trade.status],
    ["Entry", money(trade.entryPrice)],
    ["Exit", trade.exitPrice == null ? "-" : money(trade.exitPrice)],
    ["Qty", money(trade.qty)],
    ["Stop loss", trade.stopLoss == null ? "-" : money(trade.stopLoss)],
    ["Take profit", trade.takeProfit == null ? "-" : money(trade.takeProfit)],
    ["PnL", trade.pnl == null ? "-" : money(trade.pnl)],
  ];

  return `
    <div style="font-family:Arial,sans-serif;color:#0f172a">
      <h2>${event === "open" ? "Trade Opened" : "Trade Closed"}</h2>
      <p>Your deployed strategy generated a ${event} event.</p>
      <table cellpadding="6" cellspacing="0" style="border-collapse:collapse">
        ${rows
          .map(
            ([label, value]) =>
              `<tr><td style="color:#64748b;border-bottom:1px solid #e2e8f0">${label}</td><td style="border-bottom:1px solid #e2e8f0"><strong>${value}</strong></td></tr>`
          )
          .join("")}
      </table>
    </div>
  `;
}

export async function sendTradeAlert(event: TradeAlertEvent, trade: HydratedDocument<TradeDoc>): Promise<void> {
  const userId = userIdString(trade.userId);
  try {
    const settings = await TradeAlertSettings.findOne({ userId });
    if (!settings?.enabled) return;
    if (event === "open" && !settings.alertOnOpen) return;
    if (event === "close" && !settings.alertOnClose) return;
    if (!settings.senderEmail || !settings.recipientEmails.length) return;
    if (!process.env.RESEND_API_KEY) return;

    const from = process.env.RESEND_FROM_EMAIL ?? `${settings.senderName || "Arshionix Trading"} <${settings.senderEmail}>`;
    await sendResendEmail({
      from,
      to: (settings.recipientEmails as string[]).map((email: string) => email),
      subject: tradeSubject(event, trade),
      html: tradeHtml(event, trade),
      text: `${tradeSubject(event, trade)} at ${money(trade.entryPrice)}`,
      replyTo: settings.senderEmail,
    });

    await writeAppLog({
      userId,
      level: "info",
      source: "alerts",
      message: `Trade ${event} alert sent`,
      meta: { tradeId: trade._id.toString(), symbol: trade.symbol },
    }).catch(() => {});
  } catch (error) {
    await writeAppLog({
      userId,
      level: "error",
      source: "alerts",
      message: `Trade ${event} alert failed`,
      meta: {
        tradeId: trade._id.toString(),
        symbol: trade.symbol,
        error: error instanceof Error ? error.message : String(error),
      },
    }).catch(() => {});
  }
}
