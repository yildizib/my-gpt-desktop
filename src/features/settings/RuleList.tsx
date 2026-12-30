import { groupOf, RULE_GROUPS } from "../../lifecycle/default-rules";
import { type MaskingRule, validateRule } from "../../lifecycle/masking-rules";

/** The saved rules in their groups, one line each. A group without rules is not shown. */
export function RuleList({ rules, ...actions }: RuleActions & { rules: MaskingRule[] }) {
  return RULE_GROUPS.map((group) => {
    const members = rules.filter((rule) => groupOf(rule) === group);
    if (members.length === 0) return null;
    return (
      <section key={group} aria-label={group}>
        <h4 className="rule-group">
          {group}
          <span className="item-kind">
            {members.filter((rule) => rule.enabled).length} of {members.length} on
          </span>
        </h4>
        <RuleRows rules={members} {...actions} />
      </section>
    );
  });
}

interface RuleActions {
  onSwitch(rule: MaskingRule): void;
  onEdit(rule: MaskingRule): void;
  onDelete(rule: MaskingRule): void;
}

function RuleRows({ rules, onSwitch, onEdit, onDelete }: RuleActions & { rules: MaskingRule[] }) {
  return (
    <div className="items">
      {rules.map((rule) => (
        <div className="item" key={rule.id} data-testid="rule">
          <div className="item-body">
            <span className="item-line">
              <span className="item-name">{rule.name || "Unnamed rule"}</span>
              {validateRule(rule) === null ? (
                <span className="placeholder-chip">{`<${rule.kind}_1>`}</span>
              ) : (
                <span className="item-problem">Not used: it has a mistake</span>
              )}
            </span>
            <span className="item-facts mono" title={rule.pattern} data-testid="rule-pattern">
              {rule.pattern}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={rule.enabled}
            aria-label={`Use rule ${rule.name}`}
            className={rule.enabled ? "switch on" : "switch"}
            onClick={() => onSwitch(rule)}
          />
          <button
            type="button"
            className="btn"
            aria-label={`Edit ${rule.name}`}
            onClick={() => onEdit(rule)}
          >
            Edit
          </button>
          <button
            type="button"
            className="btn danger"
            aria-label={`Delete ${rule.name}`}
            onClick={() => onDelete(rule)}
          >
            Delete
          </button>
        </div>
      ))}
    </div>
  );
}
