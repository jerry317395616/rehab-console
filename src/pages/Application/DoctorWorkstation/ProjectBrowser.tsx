import {
  AppstoreOutlined,
  CheckCircleFilled,
  SearchOutlined,
} from '@ant-design/icons';
import { Alert, Button, Empty, Input, Spin } from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import css from './ProjectBrowser.module.css';
import * as S from './service';

export default function ProjectBrowser({
  visit,
  care,
  value,
  onChoose,
  disabled,
}: {
  visit: string;
  care: string;
  value?: string;
  onChoose: (v: S.Choice) => void;
  disabled: boolean;
}) {
  const [query, search] = useState('');
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    items: S.Choice[];
    error?: string;
  }>();
  const term = query.trim();
  const key = JSON.stringify([visit, care, term, attempt]);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(
      () => {
        S.references(visit, 'treatment_project', term, { care_setting: care })
          .then((items) => {
            if (live) setResult({ key, items });
          })
          .catch((e) => {
            if (live) setResult({ key, items: [], error: errorMessage(e) });
          });
      },
      term ? 240 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [visit, care, term, key]);
  const data = result?.key === key ? result : undefined;
  return (
    <aside className={css.browser} aria-label="选择治疗项目">
      <h3>
        <AppstoreOutlined />
        治疗项目
      </h3>
      <Input
        allowClear
        value={query}
        onChange={(e) => search(e.target.value)}
        aria-label="搜索治疗项目"
        placeholder="项目名称或编码"
        prefix={<SearchOutlined aria-hidden />}
        maxLength={120}
      />
      <div className={css.list} key={key}>
        {!data ? (
          <Spin size="small" />
        ) : data.error ? (
          <Alert
            type="warning"
            title={data.error}
            action={
              <Button size="small" onClick={() => retry((v) => v + 1)}>
                重试
              </Button>
            }
          />
        ) : !data.items.length ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="当前场景暂无匹配的可见项目"
          />
        ) : (
          data.items.map((item) => {
            const [label, ...code] = item.label.split(' · ');
            return (
              <button
                type="button"
                key={item.value}
                aria-pressed={value === item.value}
                onClick={() => onChoose(item)}
                disabled={disabled}
              >
                <b>{label}</b>
                {value === item.value && <CheckCircleFilled aria-hidden />}
                <small>
                  {[
                    code.join(' · '),
                    item.duration_defaults
                      ? `${item.duration_defaults.planned_duration} 分钟`
                      : '时长待核对',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </button>
            );
          })
        )}
      </div>
      {data && data.items.length >= 50 && (
        <small>仅显示前 50 项，请输入关键词缩小范围。</small>
      )}
    </aside>
  );
}
