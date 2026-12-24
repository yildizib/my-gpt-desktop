# 0005: Gemini sign-in with a Google subscription is a no-go; the official Gemini API OAuth is possible

- Status: proposed (needs the owner's decision on the open question below)
- Date: 2026-12-25 (sources checked on this date through web search; not read from the primary pages)
- Related issue: #16

## Context
The owner asked for Gemini sign-in before an API key. As with Claude (ADR 0004), the first question is whether a third-party desktop app may do that.

## Findings
- **Reusing Gemini CLI or Antigravity sign-in: not allowed.** Google's Gemini CLI terms say that using third-party software "to harvest or piggyback on Gemini CLI's OAuth authentication to access our backend services is a direct violation" and may lead to account suspension. The Antigravity terms say the same for third-party tools, and reports describe Antigravity bans for proxies. The supported route for third-party tools is a Google AI Studio or Vertex AI API key. This is the same situation as Claude, so we do not build it.
- **The official Gemini API OAuth: allowed.** Google documents OAuth for the Gemini API (https://aistudio.google.com/docs/oauth). It needs a Google Cloud project with an OAuth client of type Desktop and the scopes `cloud-platform` and `generative-language.retriever`. Requests are billed to that project, not to a Google AI Pro or Ultra subscription.
- Shipping this to other people means the app's own Google Cloud project and OAuth consent screen, and Google's verification for sensitive scopes. For one owner, the user can create their own project and paste the client ID into the app ("bring your own client").

## Decision
- Reusing the Gemini CLI or Antigravity client or tokens is a no-go.
- The official OAuth with a user-owned Google Cloud client is feasible but not yet decided: it adds setup work (a Cloud project, a consent screen) and does not use a subscription, so it saves little compared with an API key.

## Open question for the owner
Build the official OAuth with a user-provided client ID, or use the Gemini API key that is already built (#15)?
