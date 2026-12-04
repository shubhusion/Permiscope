import type { KeyboardEvent, ReactNode } from 'react';

interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: ReactNode;
}

interface TabsProps<T extends string> {
  idPrefix: string;
  label: string;
  items: readonly TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  panelClassName?: string;
  children: ReactNode;
}

/** Unstyled, accessible tabs shared by install, host and language pickers. */
export default function Tabs<T extends string>({
  idPrefix,
  label,
  items,
  value,
  onChange,
  className = 'cmd-block',
  panelClassName = 'cmd-panel',
  children,
}: TabsProps<T>) {
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number): void => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : items.length - 1;
    const next = items[(index + step) % items.length];
    onChange(next.id);
    document.getElementById(`${idPrefix}-tab-${next.id}`)?.focus();
  };

  return (
    <div className={className}>
      <div className="cmd-tabs" role="tablist" aria-label={label}>
        {items.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${item.id}`}
            aria-controls={`${idPrefix}-panel`}
            aria-selected={value === item.id}
            tabIndex={value === item.id ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(event) => move(event, index)}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>
      <div
        className={panelClassName}
        role="tabpanel"
        id={`${idPrefix}-panel`}
        aria-labelledby={`${idPrefix}-tab-${value}`}
        tabIndex={0}
      >
        {children}
      </div>
    </div>
  );
}
