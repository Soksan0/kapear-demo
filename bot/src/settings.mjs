import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const secretsPath = fileURLToPath(new URL('../.env.local', import.meta.url));
export function settings() {
  if (existsSync(secretsPath)) process.loadEnvFile(secretsPath);
  return {
    token:process.env.TELEGRAM_BOT_TOKEN,
    geminiKey:process.env.GEMINI_API_KEY,
    browsingKey:process.env.GOOGLE_SAFE_BROWSING_API_KEY,
    model:process.env.GEMINI_MODEL || 'gemini-3.8-flash',
    screenshots:process.env.KAPEAR_SCREENSHOTS === '1',
    candidateRules:process.env.KAPEAR_CANDIDATE_RULES !== '0',
  };
}
