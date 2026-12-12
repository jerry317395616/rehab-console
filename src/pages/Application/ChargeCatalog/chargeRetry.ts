import { statusOf } from '@/services/rehab/auth';
import { errorMessage } from './feedback';

// The settlement endpoint can wrap a database timeout or deadlock in
// BillingRetryError. Draft creation can return the original exception.
function temporaryFailure(error: unknown) {
  const status = statusOf(error);
  if (status === 401 || status === 403) return;
  const data = (
    error as {
      response?: { data?: { exc_type?: string; _server_messages?: string } };
    }
  )?.response?.data;
  const type = data?.exc_type;
  if (type === 'QueryTimeoutError') return '等待收费数据超时。';
  if (type === 'QueryDeadlockError' || type === 'BillingRetryError')
    return '收费数据正由其他操作处理。';
  if (type === 'ValidationError' || (!status && data?._server_messages))
    return undefined;
  if (!status || status === 408 || status >= 500)
    return '请求超时或未收到服务器的完整回复。';
  return undefined;
}

export function chargeReadError(error: unknown) {
  const reason = temporaryFailure(error);
  return reason ? `${reason}请稍后重新查询。` : errorMessage(error);
}

export function chargeRetryNotice(error: unknown) {
  const reason = temporaryFailure(error);
  if (reason)
    return `${reason}办理结果待核对，请勿重复收付款。可按原请求重试，系统会先核对原办理结果。`;
  return undefined;
}
