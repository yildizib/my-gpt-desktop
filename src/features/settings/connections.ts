import type { AuthMethod } from "../../lib/chat-types";

/** The connection cards to show for a provider, in the order it declares its auth methods. */
export function connectionCards(methods: readonly AuthMethod[]): AuthMethod[] {
  return methods.filter((method, index) => methods.indexOf(method) === index);
}
