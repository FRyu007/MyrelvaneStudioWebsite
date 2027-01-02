export interface ShortcutKeyEvent {
  readonly key: string;
  readonly repeat: boolean;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

export interface EditableKeyboardTarget {
  readonly tagName?: string;
  readonly isContentEditable?: boolean;
  closest?: (selector: string) => unknown | null;
}

export function isEditableKeyboardTarget(target: EditableKeyboardTarget | null): boolean {
  if (!target) return false;
  const tagName = target.tagName?.toUpperCase();
  return tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT" ||
    target.isContentEditable === true ||
    Boolean(target.closest?.('[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]'));
}

export function trayShortcutSlot(event: ShortcutKeyEvent, editing: boolean): number | null {
  if (editing || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return null;
  switch (event.key.toLowerCase()) {
    case "a": return 0;
    case "s": return 1;
    case "d": return 2;
    default: return null;
  }
}

export function availableTrayPiece<T extends { readonly consumed: boolean }>(
  tray: readonly T[],
  slot: number,
): T | null {
  const piece = tray[slot];
  return piece && !piece.consumed ? piece : null;
}
