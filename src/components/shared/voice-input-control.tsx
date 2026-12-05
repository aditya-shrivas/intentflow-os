"use client";

import { useEffect, useRef, useState } from "react";
import { Languages, Mic, MicOff, Square, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { PreferredIntentLanguage } from "@/store/use-app-store";

export interface SpeechLanguageOption {
  value: PreferredIntentLanguage;
  label: string;
  bcp47: "en-IN" | "hi-IN" | "mr-IN";
}

export const VOICE_LANGUAGE_OPTIONS: SpeechLanguageOption[] = [
  { value: "auto", label: "Auto (en-IN / Multi)", bcp47: "en-IN" },
  { value: "en", label: "English (en-IN)", bcp47: "en-IN" },
  { value: "hi", label: "Hindi (hi-IN)", bcp47: "hi-IN" },
  { value: "mr", label: "Marathi (mr-IN)", bcp47: "mr-IN" },
];

export function getSpeechRecognitionCode(
  lang: PreferredIntentLanguage
): "en-IN" | "hi-IN" | "mr-IN" {
  switch (lang) {
    case "hi":
      return "hi-IN";
    case "mr":
      return "mr-IN";
    case "en":
    case "auto":
    default:
      return "en-IN";
  }
}

export function mapSpeechErrorMessage(code: string): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone permission was denied. Allow mic access in browser settings or type your objective.";
    case "no-speech":
      return "No speech detected. Check your microphone and try again, or type directly.";
    case "audio-capture":
      return "No working microphone input device was found.";
    case "network":
      return "Browser speech service network error occurred. Text input remains ready.";
    case "aborted":
      return "Voice capture cancelled.";
    default:
      return `Voice recognition stopped (${code || "unexpected error"}). Text input remains available.`;
  }
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export function getBrowserSpeechRecognitionCtor():
  | (new () => SpeechRecognitionLike)
  | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

interface VoiceInputControlProps {
  transcript: string;
  onTranscriptChange: (nextText: string) => void;
  language: PreferredIntentLanguage;
  onLanguageChange: (lang: PreferredIntentLanguage) => void;
  disabled?: boolean;
  compact?: boolean;
}

export function VoiceInputControl({
  transcript,
  onTranscriptChange,
  language,
  onLanguageChange,
  disabled = false,
  compact = false,
}: VoiceInputControlProps) {
  const [supported] = useState(() => Boolean(getBrowserSpeechRecognitionCtor()));
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const cancelledRef = useRef(false);
  const transcriptRef = useRef(transcript);

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore unmount cleanup errors
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  const handleStart = () => {
    const Ctor = getBrowserSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError(
        "Web Speech API is unsupported in this browser. Type your objective instead."
      );
      return;
    }

    setVoiceError(null);
    setStatusNotice(null);
    setInterimText("");
    cancelledRef.current = false;

    try {
      const rec = new Ctor();
      rec.lang = getSpeechRecognitionCode(language);
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setListening(true);
        setStatusNotice(`Listening (${rec.lang}) — speak your objective, then stop and review.`);
      };

      rec.onresult = (event) => {
        if (cancelledRef.current) return;
        let finalChunk = "";
        let liveInterim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const item = event.results[i];
          const text = item?.[0]?.transcript ?? "";
          if (item.isFinal) {
            finalChunk += (finalChunk ? " " : "") + text.trim();
          } else {
            liveInterim += (liveInterim ? " " : "") + text.trim();
          }
        }
        setInterimText(liveInterim);
        if (finalChunk.trim()) {
          const existing = transcriptRef.current.trim();
          const merged = existing ? `${existing} ${finalChunk.trim()}` : finalChunk.trim();
          onTranscriptChange(merged);
        }
      };

      rec.onerror = (event) => {
        setListening(false);
        setInterimText("");
        if (!cancelledRef.current) {
          setVoiceError(mapSpeechErrorMessage(event.error));
        }
      };

      rec.onend = () => {
        setListening(false);
        setInterimText("");
        if (!cancelledRef.current) {
          setStatusNotice("Voice capture stopped. Edit text if needed, then submit explicitly.");
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      setListening(false);
      setVoiceError("Unable to start browser speech recognition. Text input remains ready.");
    }
  };

  const handleStop = () => {
    cancelledRef.current = false;
    try {
      recognitionRef.current?.stop();
    } catch {
      setListening(false);
    }
  };

  const handleCancel = () => {
    cancelledRef.current = true;
    setInterimText("");
    setListening(false);
    setStatusNotice("Voice capture cancelled.");
    try {
      recognitionRef.current?.abort();
    } catch {
      // Ignore abort errors
    }
  };

  const handleClear = () => {
    setInterimText("");
    setVoiceError(null);
    setStatusNotice(null);
    onTranscriptChange("");
  };

  return (
    <div className="space-y-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor={compact ? "voice-lang-palette" : "voice-lang-intent"}
            className="flex items-center gap-1 text-[11px] font-medium text-[var(--text-secondary)]"
          >
            <Languages className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            Language
          </label>
          <select
            id={compact ? "voice-lang-palette" : "voice-lang-intent"}
            value={language}
            onChange={(e) =>
              onLanguageChange(e.target.value as PreferredIntentLanguage)
            }
            disabled={disabled || listening}
            aria-label="Objective and voice recognition language"
            className="h-7 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[11px] text-[var(--text-primary)]"
          >
            {VOICE_LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {!listening ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!supported || disabled}
              onClick={handleStart}
              aria-pressed={false}
              aria-label="Start voice input"
              className="h-7 gap-1.5 text-[11px]"
            >
              {supported ? (
                <Mic className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <MicOff className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              )}
              {supported ? "Speak Objective" : "Mic Unsupported"}
            </Button>
          ) : (
            <>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={handleStop}
                aria-pressed={true}
                aria-label="Stop listening and review transcript"
                className="h-7 gap-1.5 text-[11px]"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop Listening
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={handleCancel}
                aria-label="Cancel voice capture"
                className="h-7 gap-1 text-[11px]"
              >
                <X className="h-3 w-3" />
                Cancel
              </Button>
            </>
          )}

          {transcript.trim().length > 0 && !listening && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={disabled}
              onClick={handleClear}
              aria-label="Clear objective transcript"
              className="h-7 gap-1 text-[11px] text-[var(--text-secondary)]"
            >
              <Trash2 className="h-3 w-3" />
              Clear
            </Button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {listening && (
            <Badge variant="warning" className="text-[10px] font-mono">
              Listening ({getSpeechRecognitionCode(language)})
            </Badge>
          )}
          {!compact && (
            <span className="text-[10px] text-[var(--text-secondary)]">
              Browser Speech API · Editable before submit · No raw audio stored
            </span>
          )}
        </div>
      </div>

      <div aria-live="polite" className="space-y-1">
        {interimText && (
          <div className="rounded border border-indigo-500/30 bg-indigo-500/10 px-2 py-1 text-[11px] italic text-indigo-200">
            Interim transcript: {interimText}
          </div>
        )}
        {voiceError && (
          <div className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-200">
            {voiceError}
          </div>
        )}
        {!voiceError && statusNotice && (
          <div className="text-[11px] text-[var(--text-secondary)]">{statusNotice}</div>
        )}
        {!supported && (
          <div className="text-[11px] text-[var(--text-secondary)]">
            Microphone dictation uses Web Speech API (Chrome/Edge/Safari + internet). Text input remains fully active.
          </div>
        )}
      </div>
    </div>
  );
}
