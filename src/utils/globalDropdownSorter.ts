/**
 * Global Alphabetical Dropdown Sorter
 *
 * Automatically keeps all <select> dropdown options across every ERP module
 * sorted in natural alphabetical ascending order (A -> Z, 0 -> 9),
 * while preserving top placeholder / "All" options, bottom "Others" options,
 * and calendar Month selectors.
 */

const MONTH_NAMES = new Set([
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
  'jan',
  'feb',
  'mar',
  'apr',
  'jun',
  'jul',
  'aug',
  'sep',
  'sept',
  'oct',
  'nov',
  'dec'
]);

const COLLATOR = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base'
});

function getOptionLabel(opt: HTMLOptionElement): string {
  return (opt.textContent || opt.label || opt.value || '').trim();
}

function isCalendarMonthSelect(options: HTMLOptionElement[]): boolean {
  let monthHits = 0;
  for (const opt of options) {
    const label = getOptionLabel(opt).toLowerCase();
    if (MONTH_NAMES.has(label)) {
      monthHits++;
      if (monthHits >= 6) return true;
    }
  }
  return false;
}

function isTopPinnedOption(opt: HTMLOptionElement, index: number): boolean {
  const val = (opt.value || '').trim().toLowerCase();
  if (val === '' || val === 'all' || val === 'direct') return true;
  if (opt.disabled && index === 0) return true;
  return false;
}

function isBottomPinnedOption(opt: HTMLOptionElement): boolean {
  const val = (opt.value || '').trim().toLowerCase();
  return val === '__others__' || val === 'others' || val === 'custom';
}

function sortOptionGroup(
  container: HTMLSelectElement | HTMLOptGroupElement,
  selectEl: HTMLSelectElement
): void {
  const options = Array.from(container.children).filter(
    (child): child is HTMLOptionElement => child instanceof HTMLOptionElement
  );

  if (options.length <= 1) return;
  if (isCalendarMonthSelect(options)) return;

  const topPinned: HTMLOptionElement[] = [];
  const middleSortable: HTMLOptionElement[] = [];
  const bottomPinned: HTMLOptionElement[] = [];

  options.forEach((opt, idx) => {
    if (isTopPinnedOption(opt, idx)) {
      topPinned.push(opt);
    } else if (isBottomPinnedOption(opt)) {
      bottomPinned.push(opt);
    } else {
      middleSortable.push(opt);
    }
  });

  middleSortable.sort((a, b) => COLLATOR.compare(getOptionLabel(a), getOptionLabel(b)));

  const desiredOrder = [...topPinned, ...middleSortable, ...bottomPinned];
  let alreadySorted = true;
  for (let i = 0; i < options.length; i++) {
    if (options[i] !== desiredOrder[i]) {
      alreadySorted = false;
      break;
    }
  }
  if (alreadySorted) return;

  // Preserve current DOM selection state cleanly across node moves
  const prevValue = selectEl.value;
  const prevSelectedIndex = selectEl.selectedIndex;
  const selectedSnapshot = selectEl.multiple
    ? options.map((opt) => ({ opt, selected: opt.selected }))
    : null;

  for (let i = desiredOrder.length - 1; i >= 0; i--) {
    const node = desiredOrder[i];
    const nextTarget = i + 1 < desiredOrder.length ? desiredOrder[i + 1] : null;
    if (node.nextElementSibling !== nextTarget) {
      container.insertBefore(node, nextTarget);
    }
  }

  if (selectedSnapshot) {
    for (const item of selectedSnapshot) {
      item.opt.selected = item.selected;
    }
  } else if (prevSelectedIndex >= 0 && selectEl.value !== prevValue) {
    selectEl.value = prevValue;
  }
}

export function sortSelectElement(selectEl: HTMLSelectElement): void {
  if (!selectEl || !selectEl.isConnected) return;
  if (selectEl.dataset.noSort === 'true' || selectEl.dataset.sort === 'none') return;

  const optGroups = Array.from(selectEl.children).filter(
    (child): child is HTMLOptGroupElement => child instanceof HTMLOptGroupElement
  );

  if (optGroups.length > 0) {
    for (const group of optGroups) {
      sortOptionGroup(group, selectEl);
    }
    return;
  }

  sortOptionGroup(selectEl, selectEl);
}

let initialized = false;

export function initGlobalDropdownSorter(): () => void {
  if (initialized || typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }
  initialized = true;

  let isApplyingSort = false;

  const sortMany = (selects: Iterable<HTMLSelectElement>) => {
    if (isApplyingSort) return;
    isApplyingSort = true;
    try {
      for (const sel of selects) {
        sortSelectElement(sel);
      }
    } finally {
      isApplyingSort = false;
    }
  };

  // Sort all initially mounted selects immediately
  sortMany(document.querySelectorAll('select'));

  const collectSelectsFromNode = (node: Node, bucket: Set<HTMLSelectElement>) => {
    if (node instanceof HTMLSelectElement) {
      bucket.add(node);
      return;
    }
    if (node instanceof HTMLOptionElement || node instanceof HTMLOptGroupElement) {
      const parentSelect = node.closest('select');
      if (parentSelect) bucket.add(parentSelect);
      return;
    }
    if (node instanceof HTMLElement) {
      const parentSelect = node.closest('select');
      if (parentSelect) {
        bucket.add(parentSelect);
        return;
      }
      node.querySelectorAll('select').forEach((sel) => bucket.add(sel));
    }
  };

  const observer = new MutationObserver((mutations) => {
    if (isApplyingSort) return;
    const targets = new Set<HTMLSelectElement>();

    for (const mutation of mutations) {
      collectSelectsFromNode(mutation.target, targets);
      if (mutation.type === 'childList') {
        mutation.addedNodes.forEach((added) => collectSelectsFromNode(added, targets));
      }
    }

    if (targets.size > 0) {
      sortMany(targets);
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true
  });

  return () => {
    observer.disconnect();
    initialized = false;
  };
}
