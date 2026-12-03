import {
  FilterOutlined,
  PlusOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  DrawerForm,
  ProFormDatePicker,
  ProFormSelect,
  ProFormText,
} from '@ant-design/pro-components';
import { Button, Input, Segmented, Tag } from 'antd';
import { useState } from 'react';
import { activeFilters } from '../OpsWorkspace';
import styles from './directory.module.css';
import type { Options } from './service';

export type DirectoryQuery = {
  keyword?: string;
  enabled?: string;
  company?: string;
  department?: string;
  week?: string;
  therapist?: string;
};
type Extra = Omit<DirectoryQuery, 'keyword' | 'enabled'>;
const labels = {
  company: '机构',
  department: '医疗科室',
  week: '所属周',
  therapist: '治疗师账号',
};

export default function DirectoryFilters({
  query,
  options,
  onChange,
  onCreate,
}: {
  query: DirectoryQuery;
  options: Options;
  onChange: (query: DirectoryQuery) => void;
  onCreate: () => void;
}) {
  const [keyword, setKeyword] = useState(query.keyword || '');
  const [more, setMore] = useState(false);
  const applied = (Object.keys(labels) as (keyof Extra)[]).filter(
    (key) => query[key],
  );
  return (
    <div className={styles.filters}>
      <div className={styles.toolbar}>
        <form
          className={styles.search}
          onSubmit={(event) => {
            event.preventDefault();
            onChange({ ...query, keyword: keyword.trim() || undefined });
          }}
        >
          <Input
            aria-label="计划名称查询"
            placeholder="搜索计划名称"
            allowClear
            value={keyword}
            onChange={(event) => {
              const text = event.target.value;
              setKeyword(text);
              if (!text && query.keyword)
                onChange({ ...query, keyword: undefined });
            }}
            suffix={
              <button
                type="submit"
                className={styles.searchSubmit}
                aria-label="搜索计划"
              >
                <SearchOutlined />
              </button>
            }
          />
        </form>
        <Segmented
          aria-label="筛选启停状态"
          value={query.enabled ?? 'all'}
          options={activeFilters}
          onChange={(value) =>
            onChange({
              ...query,
              enabled: value === 'all' ? undefined : String(value),
            })
          }
        />
        <Button
          aria-label="更多筛选"
          icon={<FilterOutlined />}
          onClick={() => setMore(true)}
        >
          筛选{applied.length ? `（${applied.length}）` : ''}
        </Button>
        {options.can_create && (
          <Button
            className={styles.create}
            aria-label="新增排班计划"
            type="primary"
            icon={<PlusOutlined />}
            onClick={onCreate}
          >
            <span>
              新增<span className={styles.createQualifier}>排班</span>计划
            </span>
          </Button>
        )}
      </div>
      {applied.length > 0 && (
        <div className={styles.chips}>
          {applied.map((key) => (
            <Tag
              key={key}
              closable
              onClose={() => onChange({ ...query, [key]: undefined })}
            >
              {labels[key]} ·{' '}
              {key === 'company'
                ? options.companies.find((c) => c.value === query[key])
                    ?.label || query[key]
                : key === 'department'
                  ? options.departments.find((c) => c.value === query[key])
                      ?.label || query[key]
                  : query[key]}
            </Tag>
          ))}
          <Button
            size="small"
            type="link"
            onClick={() =>
              onChange({ keyword: query.keyword, enabled: query.enabled })
            }
          >
            清除筛选
          </Button>
        </div>
      )}
      {more && (
        <DrawerForm<Extra>
          open
          title="筛选排班计划"
          width="min(380px, 100vw)"
          initialValues={query}
          drawerProps={{ destroyOnHidden: true }}
          onOpenChange={setMore}
          submitter={{ searchConfig: { submitText: '应用筛选' } }}
          onFinish={async (fields) => {
            onChange({
              keyword: query.keyword,
              enabled: query.enabled,
              company: fields.company,
              department: fields.department,
              therapist: fields.therapist?.trim() || undefined,
              week: fields.week,
            });
            setMore(false);
            return true;
          }}
        >
          <ProFormSelect
            name="company"
            label="机构"
            options={options.companies}
            allowClear
            showSearch
            fieldProps={{ optionFilterProp: 'label' }}
          />
          <ProFormSelect
            name="department"
            label="医疗科室"
            options={options.departments}
            allowClear
            showSearch
            fieldProps={{ optionFilterProp: 'label' }}
          />
          <ProFormDatePicker
            name="week"
            label="所属周"
            placeholder="选择周内任一日期"
            fieldProps={{ style: { width: '100%' } }}
          />
          <ProFormText
            name="therapist"
            label="治疗师账号"
            placeholder="输入完整账号"
          />
        </DrawerForm>
      )}
    </div>
  );
}
