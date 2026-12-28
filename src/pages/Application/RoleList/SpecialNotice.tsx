import { Alert } from 'antd';
import type { Diagnosis } from './workspace';

export function SpecialNotice({
  value,
}: {
  value: Pick<Diagnosis, 'special' | 'special_visibility'>;
}) {
  const scope = value.special_visibility;
  if (scope === 'full') return null;
  return (
    <Alert
      type="info"
      showIcon
      title={
        scope === 'partial'
          ? '仅显示当前账号有权查看的专项授权'
          : scope === 'unavailable'
            ? '当前账号无权查看专项授权'
            : '专项授权可见范围尚未确认'
      }
      description="如需核实，请联系系统权限管理员在「角色管理 → 专项授权」中查看。"
    />
  );
}

export function SpecialSummary({
  value,
}: {
  value: Pick<Diagnosis, 'special' | 'special_visibility'>;
}) {
  const rows =
    value.special_visibility === 'unavailable'
      ? []
      : value.special.filter((k) => k.active || k.expired);
  return (
    <>
      <SpecialNotice value={value} />
      {rows.map((k) => (
        <Alert
          key={k.key}
          showIcon
          type={k.expired || k.expires_soon ? 'warning' : 'success'}
          title={[
            k.label,
            k.company,
            k.expired ? '已过期' : k.expires_soon ? '14 天内到期' : '有效',
            k.until || '长期',
          ]
            .filter(Boolean)
            .join(' · ')}
          description={
            k.expired || k.expires_soon
              ? '如需继续使用，请由系统权限管理员核对审批后调整期限。'
              : undefined
          }
        />
      ))}
      {value.special_visibility === 'full' &&
        !rows.length &&
        '暂无有效专项授权'}
    </>
  );
}
