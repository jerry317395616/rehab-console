import { SafetyOutlined } from '@ant-design/icons';
import { Button, Popover, Space, Tag, Typography } from 'antd';
import { useState } from 'react';
import { type Context, type OrderRow, states } from './service';

export default function IntakeRisk({
  context,
  onOpen,
}: {
  context: Context;
  onOpen: (row: Pick<OrderRow, 'name' | 'doctype'>) => void;
}) {
  const [open, setOpen] = useState(false);
  const { allergy, records } = context;
  const alerts = records.flatMap((r) =>
    r.doctype === 'Rehab Order' &&
    !['Draft', 'Cancelled', 'Rejected'].includes(r.status)
      ? (r.order_items || [])
          .filter((i) => i.risk_notice)
          .map((i) => ({
            name: r.name,
            item: i.therapy_type,
            notice: i.risk_notice,
            by: r.reviewer_name || r.reviewer || r.author,
            at: r.modified,
            status: r.status,
          }))
      : [],
  );
  if (!allergy && !alerts.length) return null;
  const urgent = alerts.some((i) => i.notice === 'Do Not Treat');
  const label =
    allergy?.state === 'recorded'
      ? '过敏史记录'
      : allergy?.state === 'unknown'
        ? '过敏史待核实'
        : '过敏史不可见';
  return (
    <Popover
      trigger="click"
      open={open}
      onOpenChange={setOpen}
      placement="bottom"
      destroyOnHidden
      styles={{
        container: { maxWidth: 'min(420px, 90vw)' },
        content: {
          maxHeight: '55vh',
          overflowY: 'auto',
          overflowWrap: 'anywhere',
        },
      }}
      title="接诊风险核对"
      content={
        <Space orientation="vertical" size="small">
          <strong>患者档案 · 过敏史</strong>
          {allergy?.state === 'recorded' ? (
            <>
              <div style={{ whiteSpace: 'pre-wrap' }}>{allergy.text}</div>
              <Typography.Text type="secondary">
                档案更新 {allergy.updated?.slice(0, 16)}
              </Typography.Text>
            </>
          ) : (
            <div>
              {allergy?.state === 'unknown'
                ? '档案中未见过敏史记录，请当面核实。'
                : '当前无法读取过敏史，请通过授权渠道核实。'}
            </div>
          )}
          {alerts.length > 0 && <strong>本次就诊 · 医嘱风险记录</strong>}
          {alerts.map((r) => (
            <div key={r.name}>
              <Tag color={r.notice === 'Do Not Treat' ? 'red' : 'orange'}>
                {r.notice === 'Do Not Treat' ? '禁忌或风险未核实' : '注意事项'}
              </Tag>
              {r.item} · {states[r.status] || r.status}
              <Button
                type="link"
                size="small"
                onClick={() => {
                  setOpen(false);
                  onOpen({ name: r.name, doctype: 'Rehab Order' });
                }}
              >
                查看医嘱 {r.name}
              </Button>
              <div>
                <Typography.Text type="secondary">
                  医嘱更新 {r.at?.slice(0, 16)} · {r.by}
                </Typography.Text>
              </div>
            </div>
          ))}
          <Typography.Text type="secondary">
            仅列出授权可见的来源记录。历史结论需重新核实，资料缺失不能视为无风险。
          </Typography.Text>
        </Space>
      }
    >
      <Button
        type="text"
        size="small"
        icon={<SafetyOutlined />}
        style={{ color: urgent ? '#b42318' : '#925400' }}
      >
        {label}
        {alerts.length ? ` · 医嘱风险 ${alerts.length}` : ''}
      </Button>
    </Popover>
  );
}
