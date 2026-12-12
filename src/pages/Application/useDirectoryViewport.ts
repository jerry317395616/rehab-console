import { useLayoutEffect, useRef } from 'react';

// Directories share the height left below their own filters. Tables with
// native scroll.y (clinical workstations), nested tables and dialogs own theirs.
export default function useDirectoryViewport(active: boolean, route?: string) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !active || !route) return;
    let frame = 0;
    let current: HTMLElement | undefined;
    const clear = () => {
      if (!current) return;
      current.removeAttribute('data-directory-scroll');
      current.style.removeProperty('--directory-height');
      if (current.dataset.addedTab === 'true') {
        current.removeAttribute('tabindex');
        current.removeAttribute('data-added-tab');
      }
      current = undefined;
    };
    const measure = () => {
      const table = Array.from(
        root.querySelectorAll<HTMLElement>(
          '.ant-table-wrapper .ant-table-content',
        ),
      ).find(
        (el) =>
          el.offsetWidth &&
          !el.closest(
            '.ant-drawer, .ant-modal, .ant-table-cell, [role="dialog"], [aria-hidden="true"]',
          ),
      );
      if (current !== table) clear();
      if (!table) return;
      const pager = table
        .closest('.ant-table-wrapper')
        ?.querySelector<HTMLElement>('.ant-table-pagination');
      const remaining =
        window.innerHeight -
        table.getBoundingClientRect().top -
        window.scrollY -
        (pager?.offsetHeight || 0) -
        54;
      if (remaining < 210 || window.innerWidth < 768) {
        clear();
        return;
      }
      current = table;
      table.dataset.directoryScroll = '';
      table.style.setProperty(
        '--directory-height',
        `${Math.floor(remaining)}px`,
      );
      const overflow =
        table.scrollHeight > table.clientHeight ||
        table.scrollWidth > table.clientWidth;
      if (!table.hasAttribute('tabindex') && overflow) {
        table.dataset.addedTab = 'true';
        table.tabIndex = 0;
      } else if (!overflow && table.dataset.addedTab === 'true') {
        table.removeAttribute('tabindex');
        table.removeAttribute('data-added-tab');
      }
    };
    const request = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(request);
    observer.observe(root);
    const changes = new MutationObserver(request);
    changes.observe(root, { subtree: true, childList: true });
    window.addEventListener('resize', request);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      changes.disconnect();
      window.removeEventListener('resize', request);
      clear();
    };
  }, [active, route]);
  return ref;
}
