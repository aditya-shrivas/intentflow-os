import { GoogleGenAI } from "@google/genai";
import type { z } from "zod";

export class AiConfigurationError extends Error {
  readonly code = "AI_NOT_CONFIGURED";
  constructor(message: string) {
    super(message);
    this.name = "AiConfigurationError";
  }
}

export class AiTimeoutError extends Error {
  readonly code = "AI_TIMEOUT";
  constructor(message: string) {
    super(message);
    this.name = "AiTimeoutError";
  }
}

export class AiRateLimitError extends Error {
  readonly code = "AI_RATE_LIMITED";
  constructor(message: string) {
    super(message);
    this.name = "AiRateLimitError";
  }
}

export class AiUnavailableError extends Error {
  readonly code = "AI_SERVICE_UNAVAILABLE";
  constructor(message: string) {
    super(message);
    this.name = "AiUnavailableError";
  }
}

export class AiInvalidResponseError extends Error {
  readonly code = "AI_INVALID_RESPONSE";
  constructor(message: string) {
    super(message);
    this.name = "AiInvalidResponseError";
  }
}

export interface StructuredGenerationOptions<T> {
  systemPrompt: string;
  userPrompt: string;
  schema: z.ZodType<T>;
  model?: string;
  fallbackModels?: string[];
  timeoutMs?: number;
  totalDeadlineMs?: number;
  maxRetries?: number;
  temperature?: number;
}

export interface StructuredGenerationResult<T> {
  data: T;
  model: string;
  latencyMs: number;
  provider: "google-gemini";
}

export interface AiProvider {
  generateStructuredJson<T>(
    options: StructuredGenerationOptions<T>
  ): Promise<StructuredGenerationResult<T>>;
}

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return false;
  if (key.includes("your-gemini-api-key") || key.trim().length < 10) {
    return false;
  }
  return true;
}

export function getConfiguredGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
}

export function getGeminiFallbackModels(): string[] {
  const raw = process.env.GEMINI_FALLBACK_MODELS?.trim();
  if (!raw) return ["gemini-3.5-flash"];
  return raw
    .split(",")
    .map((m) => m.trim())
    .filter((m) => m.length > 0 && m.toLowerCase().startsWith("gemini-"));
}

function extractJsonPayload(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const jsonText = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(jsonText);
}

function isRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const msg = "message" in err ? String((err as { message: unknown }).message) : "";
  const status = "status" in err ? Number((err as { status: unknown }).status) : 0;
  return (
    status === 429 ||
    msg.includes("429") ||
    msg.toUpperCase().includes("RESOURCE_EXHAUSTED") ||
    msg.toLowerCase().includes("rate limit")
  );
}

function isTransientUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const msg = "message" in err ? String((err as { message: unknown }).message) : "";
  const status = "status" in err ? Number((err as { status: unknown }).status) : 0;
  return (
    status === 503 ||
    msg.includes("503") ||
    msg.toUpperCase().includes("UNAVAILABLE") ||
    msg.toLowerCase().includes("high demand")
  );
}

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = "name" in err ? String((err as { name: unknown }).name) : "";
  const msg = "message" in err ? String((err as { message: unknown }).message) : "";
  return name === "AbortError" || msg.toLowerCase().includes("aborted");
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class GeminiProvider implements AiProvider {
  private readonly defaultModel: string;

  constructor(defaultModel?: string) {
    this.defaultModel = defaultModel || getConfiguredGeminiModel();
  }

  async generateStructuredJson<T>(
    options: StructuredGenerationOptions<T>
  ): Promise<StructuredGenerationResult<T>> {
    if (!isGeminiConfigured()) {
      throw new AiConfigurationError(
        "GEMINI_API_KEY is not configured on the server."
      );
    }

    const apiKey = process.env.GEMINI_API_KEY!.trim();
    const primaryModel = options.model?.trim() || this.defaultModel;
    const candidateModels = Array.from(
      new Set([
        primaryModel,
        ...(options.fallbackModels ?? getGeminiFallbackModels()),
      ])
    ).filter((m) => m.toLowerCase().startsWith("gemini-"));

    const perAttemptTimeoutMs = options.timeoutMs ?? 25000;
    const totalDeadlineMs = options.totalDeadlineMs ?? 50000;
    const maxRetries = options.maxRetries ?? 1;
    const temperature = options.temperature ?? 0.1;

    const client = new GoogleGenAI({ apiKey });
    const startedAt = Date.now();
    const deadlineAt = startedAt + totalDeadlineMs;
    let lastError: unknown;

    for (let modelIdx = 0; modelIdx < candidateModels.length; modelIdx++) {
      const model = candidateModels[modelIdx];
      const isLastModel = modelIdx === candidateModels.length - 1;

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        const remainingMs = deadlineAt - Date.now();
        if (remainingMs <= 500) {
          throw new AiTimeoutError(
            `Gemini overall request deadline (${totalDeadlineMs}ms) exceeded.`
          );
        }

        const attemptTimeoutMs = Math.min(perAttemptTimeoutMs, remainingMs);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), attemptTimeoutMs);

        try {
          const response = await client.models.generateContent({
            model,
            contents: options.userPrompt,
            config: {
              systemInstruction: options.systemPrompt,
              responseMimeType: "application/json",
              temperature,
              abortSignal: controller.signal,
            },
          });
          clearTimeout(timer);

          const rawText = response.text;
          if (!rawText || !rawText.trim()) {
            throw new AiInvalidResponseError(
              "Gemini returned an empty response payload."
            );
          }

          let parsed: unknown;
          try {
            parsed = extractJsonPayload(rawText);
          } catch {
            throw new AiInvalidResponseError(
              "Gemini response was not valid JSON."
            );
          }

          const validated = options.schema.safeParse(parsed);
          if (!validated.success) {
            throw new AiInvalidResponseError(
              `Gemini response failed schema validation: ${validated.error.issues
                .map((i) => `${i.path.join(".")}: ${i.message}`)
                .join("; ")}`
            );
          }

          return {
            data: validated.data,
            model,
            latencyMs: Date.now() - startedAt,
            provider: "google-gemini",
          };
        } catch (err) {
          clearTimeout(timer);
          lastError = err;

          if (isAbortError(err)) {
            if (!isLastModel && deadlineAt - Date.now() > 2000) {
              break; // Try Gemini fallback model within overall deadline
            }
            throw new AiTimeoutError(
              `Gemini request timed out after ${attemptTimeoutMs}ms.`
            );
          }

          if (err instanceof AiInvalidResponseError) {
            throw err;
          }

          if (isRateLimitError(err)) {
            if (attempt < maxRetries && deadlineAt - Date.now() > 1500) {
              await sleep(500 * Math.pow(2, attempt));
              continue;
            }
            if (!isLastModel && deadlineAt - Date.now() > 2000) {
              break; // Fallback to secondary Gemini model
            }
            throw new AiRateLimitError(
              "Gemini API rate limit exceeded. Please retry shortly."
            );
          }

          if (isTransientUnavailableError(err)) {
            if (attempt < maxRetries && deadlineAt - Date.now() > 1500) {
              await sleep(700 * Math.pow(2, attempt));
              continue;
            }
            if (!isLastModel && deadlineAt - Date.now() > 2000) {
              break; // Fallback to secondary Gemini model
            }
            throw new AiUnavailableError(
              "Gemini model is temporarily overloaded (503). Please retry or select an alternate model."
            );
          }

          // Non-retryable SDK / network error (or 404 model not found -> allow fallback if another Gemini model exists)
          if (!isLastModel && deadlineAt - Date.now() > 2000) {
            break;
          }
          throw new AiInvalidResponseError(
            err instanceof Error
              ? `Gemini request failed: ${err.message}`
              : "Gemini request failed unexpectedly."
          );
        }
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new AiInvalidResponseError("Gemini request failed.");
  }
}

export const geminiProvider = new GeminiProvider();
