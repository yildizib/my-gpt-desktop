export interface PromptSuggestion {
  title: string;
  hint: string;
  prompt: string;
}

/** The starter prompts of the agreed prototype. */
export const PROMPT_SUGGESTIONS: readonly PromptSuggestion[] = [
  {
    title: "Debug an error",
    hint: "Contains an IP that gets masked",
    prompt: "Summarize this error: connection refused on 10.2.3.4:5432",
  },
  {
    title: "Draft an email",
    hint: "Contains an email that gets masked",
    prompt: "Draft a status email to dana@acme.corp about the outage.",
  },
  {
    title: "Inspect a server",
    hint: "Triggers the tool approval flow",
    prompt: "Check the logs on api-01.internal for errors",
  },
  {
    title: "Learn something",
    hint: "No sensitive data",
    prompt: "Explain how a bloom filter works",
  },
];
