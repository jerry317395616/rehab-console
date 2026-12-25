type ReadFailure = {
  code?: string;
  response?: { status?: number; headers?: Record<string, unknown> };
};

function transient(reason: unknown) {
  const error = reason as ReadFailure | null;
  const status = error?.response?.status;
  if (status != null) return [408, 502, 503, 504].includes(status);
  return ['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT'].includes(
    error?.code || '',
  );
}

// Only the read-only get_options request is eligible. Preview and save have separate recovery.
export async function loadChangeOptions<T>(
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

export function changeLoadHint(reason: unknown, task: string, message: string) {
  const { code, response } = (reason as ReadFailure | null) ?? {};
  const id = response?.headers?.['x-request-id'];
  const detail = [
    `预约 ${task}`,
    response?.status && `HTTP ${response.status}`,
    typeof id === 'string' && /^[\w.-]{1,80}$/.test(id) && `请求 ${id}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const timeout =
    response?.status === 408 ||
    response?.status === 504 ||
    (!response?.status && (code === 'ECONNABORTED' || code === 'ETIMEDOUT'));
  const hint = timeout
    ? '读取预约资料超时，请重试。'
    : transient(reason)
      ? '连接暂时中断，请重试。'
      : message;
  return `预约变更资料加载失败，尚未提交变更。${hint}（${detail}）`;
}
