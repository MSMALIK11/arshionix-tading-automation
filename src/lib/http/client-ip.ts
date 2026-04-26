export function getClientIp(req: Request): string {
  const xf = req.headers.get("x-forwarded-for");
  if (xf) return xf.split(",")[0]?.trim() ?? "unknown";
  const rip = req.headers.get("x-real-ip");
  if (rip) return rip;
  return "local";
}
