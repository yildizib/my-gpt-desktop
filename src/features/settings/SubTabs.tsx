/** The second row of tabs inside a settings tab. */
export function SubTabs<T extends string>({
  label,
  tabs,
  active,
  onSelect,
}: {
  label: string;
  tabs: ReadonlyArray<{ id: T; label: string }>;
  active: T;
  onSelect(tab: T): void;
}) {
  return (
    <div className="subtabs" role="tablist" aria-label={label}>
      {tabs.map((tab) => (
        <button
          type="button"
          role="tab"
          key={tab.id}
          aria-selected={tab.id === active}
          className={tab.id === active ? "subtab active" : "subtab"}
          onClick={() => onSelect(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
