// Server log. Never pass tokens, passwords, keys or full request bodies here.
export function logError(context: string, detail: unknown): void {
  const message = detail instanceof Error ? detail.message : typeof detail === "string" ? detail : JSON.stringify(detail);
  console.error(JSON.stringify({ level: "error", time: new Date().toISOString(), context, message: String(message).slice(0, 1000) }));
}

export function logInfo(context: string, message: string): void {
  console.log(JSON.stringify({ level: "info", time: new Date().toISOString(), context, message }));
}
