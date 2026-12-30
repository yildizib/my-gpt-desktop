import type { AuthMethod, ProviderId } from "../../lib/chat-types";

/** The connection cards to show for a provider, in the order it declares its auth methods. */
export function connectionCards(methods: readonly AuthMethod[]): AuthMethod[] {
  return methods.filter((method, index) => methods.indexOf(method) === index);
}

/** How a provider is reached: signing in, an API key, or the address of a server. */
export type ConnectionMethod = "oauth" | "apiKey" | "address";

/** One thing the user can connect: an account, an API key or a local server. */
export interface ConnectionKind {
  id: "chatgpt" | "openai-key" | "google" | "gemini-key" | "claude-key" | "ollama";
  title: string;
  provider: ProviderId | "ollama";
  method: ConnectionMethod;
  placeholder?: string;
  description: string;
}

const CHATGPT: ConnectionKind = {
  id: "chatgpt",
  title: "OpenAI OAuth",
  provider: "openai",
  method: "oauth",
  description: "Use your ChatGPT plan. Sign-in happens in your browser.",
};

const OPENAI_KEY: ConnectionKind = {
  id: "openai-key",
  title: "OpenAI API",
  provider: "openai",
  method: "apiKey",
  placeholder: "sk-…",
  description: "Pay-as-you-go access with an API key.",
};

const GOOGLE: ConnectionKind = {
  id: "google",
  title: "Gemini OAuth",
  provider: "google",
  method: "oauth",
  description: "Sign in with Google using your own Google Cloud OAuth client.",
};

const CLAUDE_KEY: ConnectionKind = {
  id: "claude-key",
  title: "Claude API",
  provider: "anthropic",
  method: "apiKey",
  placeholder: "sk-ant-…",
  description: "Pay-as-you-go access to Claude with an Anthropic API key.",
};

const OLLAMA: ConnectionKind = {
  id: "ollama",
  title: "Ollama API",
  provider: "ollama",
  method: "address",
  description: "A model server on this computer, or on one you trust.",
};

/** A Gemini API key saved before the Providers tab. It is listed while it exists, but not offered again. */
export const GEMINI_KEY: ConnectionKind = {
  id: "gemini-key",
  title: "Gemini API key",
  provider: "google",
  method: "apiKey",
  placeholder: "AIza…",
  description: "Pay-as-you-go access to Gemini with a Google AI Studio API key.",
};

/** The kinds the Add menu offers, in order. */
export const ADDABLE_KINDS: readonly ConnectionKind[] = [
  CHATGPT,
  OPENAI_KEY,
  GOOGLE,
  CLAUDE_KEY,
  OLLAMA,
];

/** Every kind that can be listed, including the Gemini API key that is no longer offered. */
export const LISTED_KINDS: readonly ConnectionKind[] = [...ADDABLE_KINDS, GEMINI_KEY];
