import { useLayoutEffect, useRef, useState } from 'react';

// A row of choices with one sliding pill behind the selected one. variant "tabs" uses the tab
// pattern (for views); variant "filter" uses radio buttons (for filters). Arrow keys move the
// selection in both.
export function PillSwitch({ label, options, value, onChange, variant = 'tabs', id }) {
  const containerRef = useRef(null);
  const buttonRefs = useRef({});
  const [pill, setPill] = useState({ left: 0, width: 0, ready: false });

  useLayoutEffect(() => {
    const button = buttonRefs.current[value];
    if (!button) return;
    setPill({ left: button.offsetLeft, width: button.offsetWidth, ready: true });
  }, [value, options]);

  function moveTo(index) {
    const next = options[(index + options.length) % options.length];
    onChange(next.value);
    buttonRefs.current[next.value]?.focus();
  }

  function onKeyDown(event, index) {
    if (event.key === 'ArrowRight') moveTo(index + 1);
    else if (event.key === 'ArrowLeft') moveTo(index - 1);
    else if (event.key === 'Home') moveTo(0);
    else if (event.key === 'End') moveTo(options.length - 1);
    else return;
    event.preventDefault();
  }

  const isTabs = variant === 'tabs';

  return (
    <div
      ref={containerRef}
      role={isTabs ? 'tablist' : 'radiogroup'}
      aria-label={label}
      id={id}
      className="relative inline-flex flex-wrap gap-1 rounded-full bg-slate-200 p-1"
    >
      {pill.ready && (
        <span
          aria-hidden="true"
          className="pill-glide absolute top-1 bottom-1 rounded-full bg-white shadow"
          style={{ transform: `translateX(${pill.left}px)`, width: pill.width }}
        />
      )}
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(node) => {
              buttonRefs.current[option.value] = node;
            }}
            type="button"
            role={isTabs ? 'tab' : 'radio'}
            aria-selected={isTabs ? selected : undefined}
            aria-checked={isTabs ? undefined : selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={`relative z-10 rounded-full px-3 py-1 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
              selected ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
