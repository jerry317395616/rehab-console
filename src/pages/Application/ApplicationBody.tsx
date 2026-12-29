import type { ComponentPropsWithRef, KeyboardEvent } from 'react';

// React also bubbles events from drawers and modals opened through portals.
// Let the picker confirm its value before cancelling the browser's implicit submit.
function confirmPickerOnly(event: KeyboardEvent<HTMLDivElement>) {
  const input = event.target;
  if (
    event.key === 'Enter' &&
    input instanceof HTMLInputElement &&
    input.form &&
    !input.form.closest('search, [role="search"]') &&
    (input.closest('.ant-picker-input') ||
      ['date', 'datetime-local', 'time'].includes(input.type))
  ) {
    event.preventDefault();
  }
}

export default function ApplicationBody({
  appName,
  ...props
}: ComponentPropsWithRef<'div'> & { appName: string }) {
  return (
    <div
      {...props}
      onKeyDown={appName === 'rehab' ? confirmPickerOnly : undefined}
    />
  );
}
