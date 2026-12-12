export interface WorkersAiBinding {
  run: (
    model: string,
    inputs: {
      messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
      temperature?: number;
      max_tokens?: number;
    }
  ) => Promise<{ response?: string } | string>;
}

export interface Env {
  DB: D1Database;
  AI?: WorkersAiBinding;
  GEMINI_API_KEY?: string;
  GEMINI_API_KEY_2?: string;
  GEMINI_API_KEY_3?: string;
  OWNER_PIN?: string;
  OWNER_SESSION_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  OWNER_EMAIL?: string;
  ASSETS?: Fetcher;
}
