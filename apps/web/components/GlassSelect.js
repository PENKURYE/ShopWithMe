import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

function SelectIcon({ name }) {
  if (name === 'sort') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M8 4v15m0-15L5 7m3-3 3 3M16 20V5m0 15 3-3m-3 3-3-3" />
      </svg>
    );
  }

  if (name === 'status') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="m8 12 2.5 2.5L16 9" />
      </svg>
    );
  }

  if (name === 'price') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z" />
        <circle cx="7.5" cy="7.5" r="1.5" />
      </svg>
    );
  }

  if (name === 'category') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 7h14M5 12h14M5 17h14" />
    </svg>
  );
}

function ChevronIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m7 10 5 5 5-5" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12 4 4L19 6" />
    </svg>
  );
}

export default function GlassSelect({
  value,
  onChange,
  options,
  label,
  icon = 'list',
  className = '',
  triggerClassName = '',
  disabled = false,
  id,
  errorId,
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [menuPosition, setMenuPosition] = useState(null);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const optionRefs = useRef([]);
  const menuId = `glass-select-${useId()}`;
  const optionCount = options.length;
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));
  const selectedOption = options[selectedIndex];

  function getMenuPosition() {
    const rect = triggerRef.current.getBoundingClientRect();
    const maxWidth = Math.max(1, window.innerWidth - 32);
    const width = Math.min(Math.max(rect.width, 232), maxWidth);
    const left = Math.max(16, Math.min(rect.left, window.innerWidth - width - 16));
    return { top: rect.bottom + 8, left, width };
  }

  function openMenu(index = selectedIndex) {
    setActiveIndex(index);
    setMenuPosition(getMenuPosition());
    setOpen(true);
  }

  function closeMenu(restoreFocus = false) {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }

  function selectOption(option) {
    onChange(option.value);
    closeMenu(true);
  }

  function handleKeyDown(event) {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      closeMenu(true);
      return;
    }

    if (event.key === 'Tab') {
      closeMenu();
      const focusable = Array.from(document.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]',
      )).filter((element) => (
        !menuRef.current?.contains(element) && element.getClientRects().length > 0
      ));
      const triggerIndex = focusable.indexOf(triggerRef.current);
      const next = focusable[triggerIndex + (event.shiftKey ? -1 : 1)];
      if (next) {
        event.preventDefault();
        next.focus();
      }
      return;
    }

    const direction = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (direction) {
      event.preventDefault();
      if (!open) {
        openMenu(event.key === 'ArrowUp' ? options.length - 1 : selectedIndex);
      } else {
        setActiveIndex((current) => (current + direction + options.length) % options.length);
      }
      return;
    }

    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const index = event.key === 'Home' ? 0 : options.length - 1;
      if (open) setActiveIndex(index);
      else openMenu(index);
    }
  }

  useEffect(() => {
    if (open) optionRefs.current[activeIndex]?.focus();
  }, [open, activeIndex]);

  useEffect(() => {
    if (!open) return undefined;

    const updatePosition = () => {
      const rect = triggerRef.current.getBoundingClientRect();
      const maxWidth = Math.max(1, window.innerWidth - 32);
      const width = Math.min(Math.max(rect.width, 232), maxWidth);
      const left = Math.max(16, Math.min(rect.left, window.innerWidth - width - 16));
      const panelHeight = menuRef.current?.getBoundingClientRect().height || 220;
      const spaceBelow = window.innerHeight - rect.bottom;
      const top = spaceBelow < panelHeight + 8 && rect.top > panelHeight + 8
        ? rect.top - panelHeight - 8
        : rect.bottom + 8;
      setMenuPosition({ top, left, width });
    };
    const closeOnOutsideClick = (event) => {
      if (!rootRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };

    updatePosition();
    document.addEventListener('pointerdown', closeOnOutsideClick);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, optionCount]);

  const rootClass = ['glass-select', className].filter(Boolean).join(' ');
  const triggerClass = ['glass-select-trigger', triggerClassName].filter(Boolean).join(' ');

  return (
    <div className={rootClass} ref={rootRef} onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        id={id}
        aria-invalid={errorId ? true : undefined}
        aria-describedby={errorId}
        className={triggerClass}
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={menuId}
        disabled={disabled}
        onClick={() => (open ? closeMenu() : openMenu())}
      >
        <span className="glass-select-icon"><SelectIcon name={icon} /></span>
        <span className="glass-select-label">{selectedOption?.label || ''}</span>
        <ChevronIcon className={`glass-select-chevron${open ? ' is-open' : ''}`} />
      </button>
      {open && menuPosition && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          className="glass-select-menu"
          id={menuId}
          role="listbox"
          aria-label={label}
          style={menuPosition}
        >
          {options.map((option, index) => {
            const isSelected = option.value === value;
            return (
              <button
                key={option.value}
                ref={(element) => { optionRefs.current[index] = element; }}
                className={`glass-select-option${isSelected ? ' is-selected' : ''}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                tabIndex={index === activeIndex ? 0 : -1}
                onClick={() => selectOption(option)}
              >
                <span className="glass-select-option-label">{option.label}</span>
                <span className="glass-select-option-check"><CheckIcon /></span>
              </button>
            );
          })}
        </div>,
        document.body,
      )}
    </div>
  );
}
