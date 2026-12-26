// Frappe may return a time without a leading zero. Keep the site's clock time.
export function formatVisitTime(value?: string | null) {
  return (value ?? '').replace(
    /^(\d{1,2}):(\d{2})(?::.*)?$/,
    (_, hour: string, minute: string) => `${hour.padStart(2, '0')}:${minute}`,
  );
}
