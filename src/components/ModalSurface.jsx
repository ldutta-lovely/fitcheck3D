import { useLayoutEffect, useRef } from 'react';

const focusableSelector =
  'button, a[href], input, select, textarea, [tabindex]';

export default function ModalSurface({
  label,
  labelledBy,
  className = '',
  onDismiss,
  children,
}) {
  const dialogRef = useRef(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;

    dialog.showModal();
    dialog.querySelector('[data-initial-focus]')?.focus();

    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  function handleTab(event) {
    if (
      event.key !== 'Tab' ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    ) {
      return;
    }

    const dialog = dialogRef.current;
    const controls = Array.from(
      dialog.querySelectorAll(focusableSelector),
    ).filter((element) =>
      element.tabIndex >= 0 &&
      !element.matches(':disabled') &&
      !element.closest('[inert]') &&
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility === 'visible',
    );

    if (controls.length === 0) {
      event.preventDefault();
      return;
    }

    const first = controls[0];
    const last = controls[controls.length - 1];
    const active = document.activeElement;

    if (
      !controls.includes(active) ||
      (event.shiftKey ? active === first : active === last)
    ) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label={label}
      aria-labelledby={labelledBy}
      className={`fitcheck-dialog ${className}`}
      onKeyDown={handleTab}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0"
        onClick={onDismiss}
      />
      {children}
    </dialog>
  );
}
