# 0004: OpenAI sign-in is a go; Claude subscription sign-in is a no-go

- Status: accepted
- Date: 2026-12-25 (sources checked on this date)
- Related issue: #10

## Context
The app should let a user sign in with their own account instead of pasting an API key. Whether a third-party desktop app may do that differs per vendor, so E04 starts with research (E04 T01) before any sign-in is built.

## Findings: OpenAI (E04-C1)
OpenAI runs an official program, Sign in with ChatGPT (SIWC), with a variant for open-source and locally hosted apps that can also use the user's ChatGPT plan for Responses API requests.

- Overview and eligibility: https://developers.openai.com/siwc/token-sharing-open-source ("ChatGPT plan usage is available to all open-source partners"; paid or remotely hosted apps need a separate interest form).
- Flow: https://developers.openai.com/siwc/token-sharing-open-source/sign-in. Authorization code with PKCE (S256), `state` and `nonce`, system browser at `https://auth.openai.com/api/accounts/authorize`, an HTTP loopback callback on `127.0.0.1` (never `localhost`, path `/auth/callback`, only the port may vary), `resource=https://api.openai.com/v1`. A new account registers a client dynamically with `client_id=dynamic_agent_client`, a stable `ext_agent_host_id` and the app's real name as `agent_name_hint`; no client secret or partner key is needed. Scopes: `openid profile email offline_access resource.invoke chatgpt.tokens.use.direct`. The token endpoint is `https://auth.openai.com/api/accounts/oauth/token`. The ID token must be validated against OpenAI's JWKS (issuer, audience, expiry, nonce).
- Tokens: https://developers.openai.com/siwc/token-sharing-open-source/token-reference. Access tokens last one hour; refresh tokens last 30 days and rotate on every refresh.
- Sessions: https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions. Refreshes must be serialized; signing out revokes the refresh token at the revocation endpoint and clears the tokens.
- Inference: https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference. `GET /v1/models` lists models (`models[].slug`, `display_name`); `POST /v1/responses` with `store: false` and `stream: true`; success only after `response.completed`. The `backend-api` endpoints must not be used.
- Terms: https://openai.com/policies/sign-in-with-chatgpt-terms/. Use the app's own name, do not ask for passwords or cookies, keep persistent token storage local and under the user's control, requests must come from the user's own runtime, no pooling or sharing of plan usage, and use OpenAI branding only as authorized ("Continue with ChatGPT").

## Findings: Claude (E04-C2)
- Anthropic's Claude Code legal page (https://code.claude.com/docs/en/legal-and-compliance) states that OAuth with Free, Pro and Max accounts "is intended exclusively for Claude Code and Claude.ai" and that using those tokens "in any other product, tool, or service ... is not permitted and constitutes a violation of the Consumer Terms of Service". It adds that third-party developers may not offer Claude.ai login in their own applications or route requests through plan credentials on behalf of users.
- Reported on 2026-02-20 by The Register (https://www.theregister.com/software/2026/02/20/anthropic-clarifies-ban-on-third-party-tool-access-to-claude/5014546) and followed by subscriptions no longer covering third-party harnesses in April 2026.
- The supported route is an API key from the Claude Console, billed per use.

## Decision
- **T03 (OpenAI OAuth): go**, using the SIWC open-source flow described above.
- **T05 (Claude OAuth): no-go.** It would break Anthropic's terms and risks the user's account. T05 is closed as not applicable. Claude is offered by API key only (T04).

## Consequences
- The OpenAI sign-in path calls the Responses API, so the provider needs a second request and stream format next to the Chat Completions one used with an API key. Models for a signed-in account come from `GET /v1/models`.
- The OSS variant is intended for open-source and locally hosted apps. This app is local; to rely on the program for the long term the project should be published as open source. That is the owner's decision and is not made here. Dynamic registration needs no approval, so development can proceed, but OpenAI may suspend access if the terms are not met.
- Tokens are stored in the macOS Keychain, which is local and under the user's control, instead of the credential file in OpenAI's example.
- The app must show only the approved "Continue with ChatGPT" button wording and its own name.
- The E04 plan changes: T05 is not applicable. Its criteria E04-C14 to C18 need an explicit plan change, agreed with the owner, before E04 can close.
- Revisit this record if Anthropic opens a third-party sign-in program or OpenAI changes the terms.
