// Origens fixas, nunca derivadas de Host ou X-Forwarded-Host.
// A Vercel antiga continua recebendo webhooks e o retorno já permitido no Supabase.
export const principal = "https://prazzo.app.br";
export const anterior = "https://painel-andamentos-backend.vercel.app";
export function origemPainel(valor = process.env.AUTH_ORIGIN, ambiente = process.env.VERCEL_ENV) {
  const url = valor?.replace(/\/$/, "");
  if (ambiente === "production" && (url === anterior || url === "https://www.prazzo.app.br")) return principal;
  return url;
}
