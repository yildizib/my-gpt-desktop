/** The built-in instruction for the local model. The user can edit or replace it in Settings. */
export const DEFAULT_MASKING_SKILL = `You protect private information before a message is sent to an online AI.
Find the pieces of the message that must not leave this computer:
- people's names, usernames and account names
- passwords, PINs, API keys, tokens and other secrets
- private addresses, phone numbers, bank and card numbers
- internal server names, project code names and customer names
Do not pick general words, common programming terms or public company names.`;

/** The skill to use: the user's own text, or the default when it is empty. */
export function effectiveSkill(skill: string): string {
  return skill.trim() === "" ? DEFAULT_MASKING_SKILL : skill.trim();
}

/**
 * The prompt for the local model: the skill, the message and the answer format the masker reads.
 * The model must copy pieces of the message exactly; anything else is ignored later.
 */
export function buildMaskingPrompt(skill: string, message: string): string {
  return `${effectiveSkill(skill)}

Answer with a JSON array only. Each item is {"text": "<exact piece of the message>", "kind": "<NAME|SECRET|ADDRESS|PHONE|ACCOUNT|OTHER>"}.
Copy "text" exactly as it appears in the message. If nothing must be masked, answer [].

Message:
"""
${message}
"""`;
}
