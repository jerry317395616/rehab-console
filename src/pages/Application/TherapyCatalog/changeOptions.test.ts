import { afterEach, expect, it, vi } from 'vitest';
import { changeLoadHint, loadChangeOptions } from './changeOptions';

afterEach(() => {
  vi.useRealTimers();
});

it('recovers a transient read only once', async () => {
  vi.useFakeTimers();
  const read = vi
    .fn()
    .mockRejectedValueOnce({ code: 'ERR_NETWORK' })
    .mockResolvedValue('ok');
  const result = loadChangeOptions(read, () => true);
  await vi.advanceTimersByTimeAsync(500);
  await expect(result).resolves.toBe('ok');
  expect(read).toHaveBeenCalledTimes(2);
});

it('stops after a second failure and cancels a scheduled retry when closed', async () => {
  vi.useFakeTimers();
  for (const closed of [false, true]) {
    let live = true;
    const error = { response: { status: 503 } };
    const read = vi.fn().mockRejectedValue(error);
    const result = expect(loadChangeOptions(read, () => live)).rejects.toBe(
      error,
    );
    await vi.advanceTimersByTimeAsync(20);
    live = !closed;
    await vi.advanceTimersByTimeAsync(1000);
    await result;
    expect(read).toHaveBeenCalledTimes(closed ? 1 : 2);
  }
});

it('never retries permission, validation, conflict, or cancellation errors', async () => {
  for (const reason of [
    { code: 'ERR_CANCELED' },
    ...[401, 403, 409, 417, 429].map((status) => ({ response: { status } })),
  ]) {
    const read = vi.fn().mockRejectedValue(reason);
    await expect(loadChangeOptions(read, () => true)).rejects.toBe(reason);
    expect(read).toHaveBeenCalledTimes(1);
  }
});

it('distinguishes timeouts, network errors and incomplete responses', () => {
  for (const failure of [
    { code: 'ECONNABORTED' },
    { code: 'ETIMEDOUT' },
    { response: { status: 504 } },
    { response: { status: 408 } },
  ]) {
    expect(changeLoadHint(failure, 'T-2', '')).toContain('读取预约资料超时');
  }
  expect(changeLoadHint({ code: 'ERR_NETWORK' }, 'T-2', '')).toContain(
    '连接暂时中断',
  );
  expect(changeLoadHint(undefined, 'T-2', '返回的预约资料不完整')).toContain(
    '资料不完整',
  );
  expect(
    changeLoadHint(
      { code: 'ETIMEDOUT', response: { status: 403 } },
      'T-2',
      '权限受限',
    ),
  ).toContain('权限受限');
});

it('shows the task, status and safe request reference without exposing the response body', () => {
  const failure = {
    response: {
      status: 503,
      headers: { 'x-request-id': 'R-01' },
      data: 'private',
    },
  };
  const text = changeLoadHint(failure, 'T-2', '');
  expect(text).toContain('尚未提交变更');
  expect(text).toContain('预约 T-2 · HTTP 503 · 请求 R-01');
  expect(text).not.toContain('private');
  failure.response.headers['x-request-id'] = 'unsafe\nvalue';
  expect(changeLoadHint(failure, 'T-2', '')).not.toContain('unsafe');
});
