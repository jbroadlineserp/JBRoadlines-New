import { useEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Check, Search } from 'lucide-react';

function extractOptions(selectEl) {
  const items = [];
  if (!selectEl) return items;

  const pushOption = (opt, groupLabel = null) => {
    items.push({
      value: opt.value,
      label: opt.textContent?.trim() || opt.label || opt.value,
      disabled: !!opt.disabled,
      group: groupLabel,
    });
  };

  for (const child of Array.from(selectEl.children)) {
    if (child.tagName === 'OPTGROUP') {
      const grp = child.label || '';
      for (const sub of Array.from(child.children)) {
        if (sub.tagName === 'OPTION') pushOption(sub, grp);
      }
    } else if (child.tagName === 'OPTION') {
      pushOption(child, null);
    }
  }
  return items;
}

function commitSelectValue(selectEl, nextValue) {
  const prevValue = selectEl.value;
  if (prevValue === nextValue) return;

  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  if (nativeSetter) {
    nativeSetter.call(selectEl, nextValue);
  } else {
    selectEl.value = nextValue;
  }

  if (selectEl._valueTracker && typeof selectEl._valueTracker.setValue === 'function') {
    selectEl._valueTracker.setValue(prevValue);
  }

  selectEl.dispatchEvent(new Event('input', { bubbles: true }));
  selectEl.dispatchEvent(new Event('change', { bubbles: true }));
}

export default function GlobalSelectEnhancer() {
  const [openState, setOpenState] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const menuRef = useRef(null);
  const searchInputRef = useRef(null);
  const activeSelectRef = useRef(null);
  const filteredRef = useRef([]);
  const highlightRef = useRef(0);
  highlightRef.current = highlightIdx;

  const closeMenu = useCallback(() => {
    if (activeSelectRef.current) {
      activeSelectRef.current.removeAttribute('data-select-open');
      activeSelectRef.current = null;
    }
    setOpenState(null);
    setSearchTerm('');
  }, []);

  const computeMenuPosition = useCallback((selectEl, optionCount) => {
    const rect = selectEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(rect.width, vw - 16);
    const hasSearch = optionCount >= 10;
    const estimatedHeight = Math.min(optionCount * 36 + (hasSearch ? 50 : 12) + 12, 290);

    const spaceBelow = vh - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const openUpward = spaceBelow < Math.min(estimatedHeight, 180) && spaceAbove > spaceBelow;

    let left = rect.left;
    if (left + width > vw - 8) {
      left = Math.max(8, vw - width - 8);
    }

    const maxHeight = Math.max(
      120,
      Math.min(280, openUpward ? spaceAbove - 6 : spaceBelow - 6)
    );

    return {
      left,
      width,
      maxHeight,
      top: openUpward ? undefined : rect.bottom + 6,
      bottom: openUpward ? vh - rect.top + 6 : undefined,
      openUpward,
    };
  }, []);

  const openForSelect = useCallback(
    (selectEl) => {
      if (!selectEl || selectEl.disabled || selectEl.multiple) return;
      if (selectEl.size > 1 || selectEl.dataset.nativeSelect === 'true') return;

      if (activeSelectRef.current === selectEl) {
        closeMenu();
        return;
      }

      if (activeSelectRef.current) {
        activeSelectRef.current.removeAttribute('data-select-open');
      }

      const options = extractOptions(selectEl);
      if (options.length === 0) return;

      const selectedIdx = Math.max(
        0,
        options.findIndex((o) => o.value === selectEl.value)
      );
      const pos = computeMenuPosition(selectEl, options.length);

      selectEl.setAttribute('data-select-open', 'true');
      activeSelectRef.current = selectEl;
      setSearchTerm('');
      setHighlightIdx(selectedIdx);
      setOpenState({
        selectEl,
        options,
        currentValue: selectEl.value,
        pos,
      });
    },
    [closeMenu, computeMenuPosition]
  );

  // Intercept native select mouse & keyboard triggers globally
  useEffect(() => {
    const onMouseDownCapture = (e) => {
      const target = e.target;
      if (target && target.tagName === 'SELECT') {
        if (target.disabled || target.multiple || target.size > 1 || target.dataset.nativeSelect === 'true') {
          return;
        }
        e.preventDefault();
        target.focus();
        openForSelect(target);
        return;
      }

      // Close if clicking outside the open dropdown menu
      if (activeSelectRef.current && menuRef.current && !menuRef.current.contains(target)) {
        closeMenu();
      }
    };

    const onKeyDownCapture = (e) => {
      const target = e.target;
      if (target && target.tagName === 'SELECT' && !target.multiple && target.size <= 1 && !target.disabled) {
        if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
          e.preventDefault();
          if (activeSelectRef.current !== target) {
            openForSelect(target);
            return;
          }
        }
      }

      if (!activeSelectRef.current) return;
      if (e.key === 'Escape' || e.key === 'Tab') {
        closeMenu();
        return;
      }

      const list = filteredRef.current;
      if (!list || list.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightIdx((idx) => (idx + 1) % list.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightIdx((idx) => (idx - 1 + list.length) % list.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const item = list[highlightRef.current];
        if (item && !item.disabled) {
          const el = activeSelectRef.current;
          closeMenu();
          commitSelectValue(el, item.value);
          el.focus();
        }
      }
    };

    document.addEventListener('mousedown', onMouseDownCapture, true);
    document.addEventListener('keydown', onKeyDownCapture, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDownCapture, true);
      document.removeEventListener('keydown', onKeyDownCapture, true);
    };
  }, [openForSelect, closeMenu]);

  // Reposition on window resize; close on outer page scroll
  useEffect(() => {
    if (!openState) return;
    const onScroll = (e) => {
      if (menuRef.current && menuRef.current.contains(e.target)) return;
      closeMenu();
    };
    const onResize = () => {
      if (!activeSelectRef.current) return;
      const pos = computeMenuPosition(activeSelectRef.current, openState.options.length);
      setOpenState((prev) => (prev ? { ...prev, pos } : null));
    };

    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [openState, closeMenu, computeMenuPosition]);

  // Focus search input when large dropdown opens, or scroll selected item into view
  useEffect(() => {
    if (!openState || !menuRef.current) return;
    if (openState.options.length >= 10 && searchInputRef.current) {
      searchInputRef.current.focus();
    }
    const activeEl = menuRef.current.querySelector('[data-selected="true"]');
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [openState?.selectEl]);

  if (!openState) {
    filteredRef.current = [];
    return null;
  }

  const showSearch = openState.options.length >= 10;
  const q = searchTerm.trim().toLowerCase();
  const filteredOptions = q
    ? openState.options.filter(
        (o) =>
          o.label.toLowerCase().includes(q) ||
          (o.group && o.group.toLowerCase().includes(q))
      )
    : openState.options;
  filteredRef.current = filteredOptions;

  const handleSelectOption = (opt) => {
    if (opt.disabled) return;
    const el = openState.selectEl;
    closeMenu();
    commitSelectValue(el, opt.value);
    el.focus();
  };

  const handleMenuKeyDown = (e) => {
    if (filteredOptions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((idx) => (idx + 1) % filteredOptions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((idx) => (idx - 1 + filteredOptions.length) % filteredOptions.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = filteredOptions[highlightIdx];
      if (item && !item.disabled) handleSelectOption(item);
    }
  };

  let lastGroup = null;

  return createPortal(
    <div
      ref={menuRef}
      role="listbox"
      onKeyDown={handleMenuKeyDown}
      className={`jb-select-dropdown ${openState.pos.openUpward ? 'origin-bottom' : 'origin-top'}`}
      style={{
        position: 'fixed',
        left: `${openState.pos.left}px`,
        top: openState.pos.top !== undefined ? `${openState.pos.top}px` : undefined,
        bottom: openState.pos.bottom !== undefined ? `${openState.pos.bottom}px` : undefined,
        width: `${openState.pos.width}px`,
        zIndex: 9999,
      }}
    >
      {showSearch && (
        <div className="jb-select-search-wrap">
          <Search size={13} className="jb-select-search-icon" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setHighlightIdx(0);
            }}
            placeholder="Search..."
            className="jb-select-search-input"
          />
        </div>
      )}

      <div
        className="jb-select-list"
        style={{ maxHeight: `${openState.pos.maxHeight}px` }}
      >
        {filteredOptions.length === 0 ? (
          <div className="jb-select-empty">No options found</div>
        ) : (
          filteredOptions.map((opt, idx) => {
            const isSelected = opt.value === openState.currentValue;
            const isHighlighted = idx === highlightIdx;
            const showGroupHeader = opt.group && opt.group !== lastGroup;
            if (opt.group) lastGroup = opt.group;

            return (
              <div key={`${opt.value}-${idx}`}>
                {showGroupHeader && (
                  <div className="jb-select-group">{opt.group}</div>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  data-selected={isSelected ? 'true' : undefined}
                  onMouseEnter={() => setHighlightIdx(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleSelectOption(opt);
                  }}
                  className={`jb-select-option ${isSelected ? 'is-selected' : ''} ${
                    isHighlighted ? 'is-highlighted' : ''
                  } ${opt.disabled ? 'is-disabled' : ''}`}
                >
                  <span className="jb-select-option-label">{opt.label}</span>
                  {isSelected && <Check size={14} className="jb-select-check" />}
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>,
    document.body
  );
}
