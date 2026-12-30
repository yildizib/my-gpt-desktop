import type { AuthMethod, ProviderId } from "../../lib/chat-types";
import type { ProviderKey } from "../../lib/enabled-providers";

/** The connection cards to show for a provider, in the order it declares its auth methods. */
export function connectionCards(methods: readonly AuthMethod[]): AuthMethod[] {
  return methods.filter((method, index) => methods.indexOf(method) === index);
}

/** One thing the user can connect: an account or an API key of a provider. */
export interface ConnectionKind {
  id: "chatgpt" | "openai-key" | "google" | "gemini-key" | "claude-key";
  title: string;
  provider: ProviderId;
  method: AuthMethod;
  placeholder?: string;
  description: string;
}

const KINDS: { provider: ProviderKey; kinds: ConnectionKind[] }[] = [
  {
    provider: "openai",
    kinds: [
      {
        id: "chatgpt",
        title: "ChatGPT account",
        provider: "openai",
        method: "oauth",
        description: "Use your ChatGPT plan. Sign-in happens in your browser.",
      },
      {
        id: "openai-key",
        title: "OpenAI API key",
        provider: "openai",
        method: "apiKey",
        placeholder: "sk-…",
        description: "Pay-as-you-go access with an API key.",
      },
    ],
  },
  {
    provider: "gemini",
    kinds: [
      {
        id: "google",
        title: "Google account",
        provider: "google",
        method: "oauth",
        description: "Sign in with Google using your own Google Cloud OAuth client.",
      },
      {
        id: "gemini-key",
        title: "Gemini API key",
        provider: "google",
        method: "apiKey",
        placeholder: "AIza…",
        description: "Pay-as-you-go access to Gemini with a Google AI Studio API key.",
      },
    ],
  },
  {
    provider: "claude",
    kinds: [
      {
        id: "claude-key",
        title: "Claude API key",
        provider: "anthropic",
        method: "apiKey",
        placeholder: "sk-ant-…",
        description: "Pay-as-you-go access to Claude with an Anthropic API key.",
      },
    ],
  },
];

/** The kinds of the providers that are switched on, each only when its provider offers the method. */
export function connectionKinds(
  enabled: readonly ProviderKey[],
  methods: Partial<Record<ProviderId, readonly AuthMethod[]>>,
): ConnectionKind[] {
  return KINDS.filter((entry) => enabled.includes(entry.provider)).flatMap((entry) =>
    entry.kinds.filter((kind) =>
      connectionCards(methods[kind.provider] ?? []).includes(kind.method),
    ),
  );
}
