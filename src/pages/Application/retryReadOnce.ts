export type ReadFailure = {
  code?: string;
  response?: { status?: number; headers?: Record<string, unknown> };
};

export function transient(reason: unknown) {
  const error = reason as ReadFailure | null;
  const status = error?.response?.status;
  if (status != null) return [408, 502, 503, 504].includes(status);
  return ['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT'].includes(
    error?.code || '',
  );
}

// Only for idempotent reads. Never retry a command or a permission failure.
export async function retryReadOnce<T>(
  read: () => Promise<T>,
  current: () => boolean,
) {
  try {
    return await read();
  } catch (reason) {
    if (!current() || !transient(reason)) throw reason;
    await new Promise((resolve) => setTimeout(resolve, 450));
    if (!current()) throw reason;
    return read();
  }
}

export function readFailureMessage(reason: unknown, message: string) {
  const { code, response } = (reason as ReadFailure | null) ?? {};
  const timeout =
    response?.status === 408 ||
    response?.status === 504 ||
    (!response?.status && (code === 'ECONNABORTED' || code === 'ETIMEDOUT'));
  const hint = timeout
    ? '读取超时'
    : transient(reason)
      ? '连接暂时中断'
      : message;
  return [hint, response?.status && `HTTP ${response.status}`]
    .filter(Boolean)
    .join(' · ');
}
