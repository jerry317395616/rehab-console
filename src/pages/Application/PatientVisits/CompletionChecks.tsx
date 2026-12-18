import { Alert, Checkbox, Space, Typography } from 'antd';
import type { Preview } from './service';

export function CompletionChecks({
  checks,
  checked,
  onChange,
  disabled,
}: {
  checks: Preview['checks'];
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled: boolean;
}) {
  if (!checks) return null;
  return (
    <Alert
      showIcon
      type={checks.blocked ? 'error' : checks.ack_required ? 'warning' : 'info'}
      title={
        checks.phase +
        ' · 本人本次病历已完成 ' +
        checks.completed +
        ' 份，草稿 ' +
        checks.drafts +
        ' 份'
      }
      description={
        <Space orientation="vertical" size={6}>
          {checks.blocked && <strong>{checks.blocked}</strong>}
          {!checks.completed && (
            <span>
              未见本人在本站完成的病历，请先书写或核实院内病历系统中的记录。
            </span>
          )}
          {checks.drafts > 0 && (
            <span>完成接诊可能影响草稿编辑，请先核对未完成的内容。</span>
          )}
          {checks.review.length > 0 && (
            <span>
              最近完成的病历中未识别到以下栏目内容，请核查原文或院内病历。
              <br />
              {checks.review.join('、')}
            </span>
          )}
          <Typography.Text type="secondary">
            栏目识别仅供提示。请核对患者、诊断、处理意见及医师签名。完成接诊不会结束康复疗程。
          </Typography.Text>
          {checks.ack_required && !checks.blocked && (
            <Checkbox
              checked={checked}
              disabled={disabled}
              onChange={(e) => onChange(e.target.checked)}
            >
              已核对本次病历和上述提示，确认病历已按院内要求完成
            </Checkbox>
          )}
        </Space>
      }
    />
  );
}

export function canConfirm(checks: Preview['checks'], checked: boolean) {
  return !checks?.blocked && (!checks?.ack_required || checked);
}
