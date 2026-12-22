import { DownloadOutlined, SearchOutlined } from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  DatePicker,
  Input,
  Modal,
  Select,
  Space,
  Switch,
} from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import calendar from '../DateRange.module.css';
import s from './Jobs.module.css';
import { call, issue, type Overview } from './workspace';

export type Filters = Record<string, string>;
export function AuditFilters({
  overview,
  role,
  user,
  apply,
  filters,
  canExport,
  refresh,
}: {
  overview?: Overview;
  role?: string;
  user?: string;
  apply: (data: Filters) => void;
  filters: Filters;
  canExport: boolean;
  refresh: () => void;
}) {
  const [query, set] = useState<Filters>({});
  const [download, open] = useState(false);
  const fields = { ...query, role: role || query.role || '', user: user || '' };
  const dirty = JSON.stringify(filters) !== JSON.stringify(fields);
  return (
    <ProCard size="small" variant="outlined">
      <form
        className={s.stack}
        onSubmit={(e) => {
          e.preventDefault();
          apply(fields);
        }}
      >
        <div className={s.auditGrid}>
          {!role && overview && (
            <Select
              allowClear
              aria-label="按岗位筛选"
              placeholder="全部岗位"
              options={overview.jobs.map((j) => ({
                label: j.label,
                value: j.name,
              }))}
              value={query.role || undefined}
              onChange={(role) => set({ ...query, role })}
            />
          )}
          <DatePicker.RangePicker
            classNames={{ popup: { root: calendar.datePopup } }}
            aria-label="操作日期范围"
            placeholder={['变更起日', '变更止日']}
            value={
              query.date_from
                ? [dayjs(query.date_from), dayjs(query.date_to)]
                : null
            }
            onChange={(_, dates) =>
              set({ ...query, date_from: dates[0], date_to: dates[1] })
            }
          />
          <Input
            allowClear
            maxLength={120}
            aria-label="操作人账号"
            placeholder="操作人账号"
            value={query.actor || ''}
            onChange={(e) => set({ ...query, actor: e.target.value })}
          />
          {!user && (
            <Input
              allowClear
              maxLength={120}
              aria-label="涉及账号"
              placeholder="涉及账号"
              value={query.account || ''}
              onChange={(e) => set({ ...query, account: e.target.value })}
            />
          )}
        </div>
        <div className={s.spread}>
          <Space>
            <Switch
              size="small"
              checked={query.risk === 'high'}
              aria-label="仅高风险"
              onChange={(v) => set({ ...query, risk: v ? 'high' : '' })}
            />
            仅高风险
          </Space>
          <Space wrap>
            {canExport && (
              <Button
                disabled={dirty}
                icon={<DownloadOutlined />}
                onClick={() => open(true)}
              >
                导出记录
              </Button>
            )}
            <Button
              onClick={() => {
                set({});
                apply({ role: role || '', user: user || '' });
              }}
            >
              重置
            </Button>
            <Button type="primary" htmlType="submit" icon={<SearchOutlined />}>
              查询
            </Button>
          </Space>
        </div>
        {dirty && (
          <span className={s.hint}>筛选条件已修改，点击查询刷新记录。</span>
        )}
      </form>
      {download && (
        <Export
          filters={filters}
          close={() => open(false)}
          saved={() => {
            open(false);
            refresh();
          }}
        />
      )}
    </ProCard>
  );
}

type Result = { token: string; count: number; high: number };
function Export({
  filters,
  close,
  saved,
}: {
  filters: Filters;
  close: () => void;
  saved: () => void;
}) {
  const [purpose, set] = useState('');
  const [preview, show] = useState<Result>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  async function submit() {
    if (busy) return;
    fail('');
    wait(true);
    const payload = { purpose: purpose.trim(), filters };
    try {
      if (!preview) {
        show(await call<Result>('audit.export', payload, true));
        return;
      }
      const result = await call<{ csv: string }>(
        'audit.export',
        { ...payload, token: preview.token },
        true,
      );
      const url = URL.createObjectURL(
        new Blob([result.csv], { type: 'text/csv;charset=utf-8;' }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = `康复岗位变更记录-${dayjs().format('YYYYMMDD-HHmmss')}.csv`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      saved();
    } catch (e) {
      fail(issue(e));
      show(undefined);
    } finally {
      wait(false);
    }
  }
  return (
    <Modal
      open
      title="导出岗位变更记录"
      cancelText="取消"
      onCancel={close}
      closable={!busy}
      cancelButtonProps={{ disabled: busy }}
      okButtonProps={{ disabled: purpose.trim().length < 5 }}
      confirmLoading={busy}
      okText={preview ? '确认导出' : '预览导出'}
      onOk={submit}
    >
      <div className={s.stack}>
        {error && <Alert type="error" title={error} showIcon />}
        <Alert
          showIcon
          type="warning"
          title={
            preview
              ? `本次导出 ${preview.count} 条，含 ${preview.high} 条高风险变更`
              : '导出所有符合已查询条件的可见记录，最多 500 条'
          }
          description="文件含账号和岗位权限明细，请妥善保管。导出用途、操作人和记录范围将留痕。"
        />
        <Input.TextArea
          aria-label="导出用途"
          readOnly={!!preview}
          disabled={busy}
          value={purpose}
          showCount
          maxLength={300}
          placeholder="填写实际导出用途，至少 5 个字"
          onChange={(e) => set(e.target.value)}
        />
        {preview && (
          <Button disabled={busy} onClick={() => show(undefined)}>
            返回修改
          </Button>
        )}
      </div>
    </Modal>
  );
}
