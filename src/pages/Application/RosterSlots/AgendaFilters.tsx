import {
  FilterOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  DrawerForm,
  ProFormDatePicker,
  ProFormSelect,
  ProFormText,
} from '@ant-design/pro-components';
import { Button, type FormInstance, Input, Segmented, Tag } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useEffect, useState } from 'react';
import { activeFilters } from '../OpsWorkspace';
import styles from './agenda.module.css';
import { iso, type Period } from './SlotCalendar';
import { kinds, type Options } from './service';

type Filters = {
  company?: string;
  department?: string;
  plan?: string;
  work_kind?: string;
};
export type AgendaQuery = Period &
  Filters & { keyword?: string; enabled?: string };
const labels = {
  company: '机构',
  department: '医疗科室',
  work_kind: '工作类型',
  plan: '来源计划',
};

export default function AgendaFilters({
  query,
  options,
  onChange,
  onReload,
}: {
  query: AgendaQuery;
  options: Options;
  onChange: (query: AgendaQuery) => void;
  onReload: () => void;
}) {
  const [more, setMore] = useState(false);
  const [input, setInput] = useState(query.keyword || '');
  useEffect(() => setInput(query.keyword || ''), [query.keyword]);
  const applied = (Object.keys(labels) as (keyof Filters)[]).filter(
    (k) => query[k],
  );
  function applyKeyword() {
    onChange({ ...query, keyword: input.trim() || undefined });
  }
  return (
    <>
      <div className={styles.tools}>
        <form
          className={styles.search}
          onSubmit={(e) => {
            e.preventDefault();
            applyKeyword();
          }}
        >
          <Input
            aria-label="人员姓名或账号"
            placeholder="姓名或账号"
            maxLength={120}
            allowClear
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              if (!e.target.value && query.keyword)
                onChange({ ...query, keyword: undefined });
            }}
            suffix={
              <button type="submit" aria-label="搜索人员">
                <SearchOutlined />
              </button>
            }
          />
        </form>
        <Segmented
          aria-label="筛选启停状态"
          value={query.enabled ?? 'all'}
          options={activeFilters}
          onChange={(v) =>
            onChange({ ...query, enabled: v === 'all' ? undefined : v })
          }
        />
        <Button
          icon={<FilterOutlined />}
          aria-label="更多筛选"
          onClick={() => setMore(true)}
        >
          筛选{applied.length ? ` (${applied.length})` : ''}
        </Button>
        <Button
          type="text"
          icon={<ReloadOutlined />}
          aria-label="刷新班次"
          title="刷新班次"
          onClick={onReload}
        />
      </div>
      {!!applied.length && (
        <div className={styles.chips}>
          {applied.map((key) => {
            const value = query[key];
            const choices =
              key === 'company'
                ? options.companies
                : key === 'department'
                  ? options.departments
                  : [];
            const text =
              key === 'work_kind'
                ? kinds[value as keyof typeof kinds]
                : choices.find((c) => c.value === value)?.label;
            return (
              <Tag
                closable
                key={key}
                onClose={() => onChange({ ...query, [key]: undefined })}
              >
                {labels[key]} · {text || value}
              </Tag>
            );
          })}
        </div>
      )}
      {more && (
        <DrawerForm<Filters & Period>
          title="筛选排班明细"
          open
          width="min(380px, 100vw)"
          initialValues={query}
          drawerProps={{ destroyOnHidden: true }}
          onOpenChange={setMore}
          submitter={{ searchConfig: { submitText: '应用筛选' } }}
          onFinish={async (v) => {
            onChange({
              ...query,
              starts_on: dayjs(v.starts_on).format(iso),
              ends_on: dayjs(v.ends_on).format(iso),
              company: v.company,
              department: v.department,
              work_kind: v.work_kind,
              plan: v.plan?.trim() || undefined,
            });
            return true;
          }}
        >
          <ProFormDatePicker
            name="starts_on"
            label="开始日期"
            rules={[{ required: true, message: '请选择开始日期' }]}
            fieldProps={{ style: { width: '100%' } }}
          />
          <ProFormDatePicker
            name="ends_on"
            label="结束日期"
            dependencies={['starts_on']}
            fieldProps={{ style: { width: '100%' } }}
            rules={[
              { required: true, message: '请选择结束日期' },
              ({ getFieldValue }: FormInstance) => ({
                validator: async (_: unknown, v?: Dayjs | string) => {
                  const from = getFieldValue('starts_on');
                  if (!from || !v) return;
                  const days = dayjs(v)
                    .startOf('day')
                    .diff(dayjs(from).startOf('day'), 'day');
                  if (days < 0) throw Error('结束日期须在开始日期当天或之后');
                  if (days > 366)
                    throw Error('查询范围最多 367 天，请缩小日期范围');
                },
              }),
            ]}
          />
          <ProFormSelect
            name="company"
            label="机构"
            options={options.companies}
            fieldProps={{ showSearch: true, optionFilterProp: 'label' }}
          />
          <ProFormSelect
            name="department"
            label="医疗科室"
            options={options.departments}
            fieldProps={{ showSearch: true, optionFilterProp: 'label' }}
          />
          <ProFormSelect name="work_kind" label="工作类型" valueEnum={kinds} />
          <ProFormText
            name="plan"
            label="来源计划编号"
            placeholder="输入完整的计划编号"
          />
        </DrawerForm>
      )}
    </>
  );
}
