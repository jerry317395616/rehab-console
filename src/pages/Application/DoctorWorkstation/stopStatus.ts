export type StopInfo = {
  stop_state?: 'Scheduled' | 'Stopped';
  stop_at?: string;
};

export function stopLabel(row: StopInfo) {
  if (!row.stop_state) return '';
  return row.stop_state === 'Scheduled' ? '待停止' : '已停止';
}

export function stopTime(row: StopInfo) {
  return row.stop_at?.slice(0, 19).replace('T', ' ') || '';
}

export function stopNotice(row: StopInfo) {
  if (!row.stop_state) return '';
  const time = stopTime(row);
  return time ? `${stopLabel(row)} · 医院时间 ${time}` : stopLabel(row);
}
