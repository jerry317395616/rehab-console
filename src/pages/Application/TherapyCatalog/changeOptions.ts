import { type ReadFailure, transient } from '../retryReadOnce';

export { retryReadOnce as loadChangeOptions } from '../retryReadOnce';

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
