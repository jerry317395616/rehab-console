import { SearchOutlined } from '@ant-design/icons';
import {
  Alert,
  Button,
  Checkbox,
  Empty,
  Input,
  Modal,
  Skeleton,
  Tag,
} from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage } from './feedback';
import styles from './OrderItemCharges.module.css';
import { labelFor } from './PricingBasis';
import { get, type LinkOption } from './service';

export function useChargeOptions(open: boolean, keyword: string) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    keyword: string;
    options: LinkOption[];
    error?: string;
  }>();
  useEffect(() => {
    if (!open) {
      setResult(undefined);
      return;
    }
    let current = true;
    const timer = window.setTimeout(
      () => {
        get<LinkOption[]>('order_item_charges', 'search_items', { keyword })
          .then((options) => {
            if (!current) return;
            const unique = new Map(
              options
                .filter((option) => option.value)
                .map((option) => [option.value, option]),
            );
            setResult({ keyword, options: [...unique.values()] });
          })
          .catch((reason) => {
            if (current)
              setResult({ keyword, options: [], error: errorMessage(reason) });
          });
      },
      keyword ? 220 : 0,
    );
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [open, keyword, attempt]);
  return {
    current: result?.keyword === keyword ? result : undefined,
    retry: () => {
      setResult(undefined);
      setAttempt((value) => value + 1);
    },
  };
}

export default function OrderItemChargesBatch({
  existing,
  remaining,
  showUnit,
  onCancel,
  onAdd,
}: {
  existing: Set<string | undefined>;
  remaining: number;
  showUnit: boolean;
  onCancel: () => void;
  onAdd: (items: LinkOption[]) => void;
}) {
  const [keyword, setKeyword] = useState('');
  const [staged, setStaged] = useState<LinkOption[]>([]);
  const { current, retry } = useChargeOptions(true, keyword);
  const candidates = current?.options ?? [];
  const available = candidates.filter((item) => !existing.has(item.value));
  const selected = new Set(staged.map((item) => item.value));
  const selectedHere = available.filter((item) =>
    selected.has(item.value),
  ).length;
  const full = staged.length >= remaining;
  const remove = (code: string) =>
    setStaged((items) => items.filter((item) => item.value !== code));
  const add = (choices: LinkOption[]) =>
    setStaged((items) => {
      const next = new Map(items.map((item) => [item.value, item]));
      for (const choice of choices) {
        if (next.size >= remaining) break;
        if (!existing.has(choice.value)) next.set(choice.value, choice);
      }
      return [...next.values()];
    });
  return (
    <Modal
      open
      className={styles.batch}
      width={640}
      title="批量添加收费项目"
      onCancel={onCancel}
      cancelText="取消"
      okText={`加入明细（${staged.length}）`}
      okButtonProps={{ disabled: !staged.length || staged.length > remaining }}
      onOk={() => onAdd(staged)}
    >
      <Input
        prefix={<SearchOutlined aria-hidden />}
        allowClear
        maxLength={120}
        value={keyword}
        onChange={(e) => setKeyword(e.target.value)}
        onPressEnter={(event) => event.preventDefault()}
        aria-label="批量搜索收费项目"
        placeholder="按收费项目名称或编码搜索"
      />
      <div className={styles.batchBar}>
        <Checkbox
          checked={available.length > 0 && selectedHere === available.length}
          indeterminate={selectedHere > 0 && selectedHere < available.length}
          disabled={!available.length || (!selectedHere && full)}
          onChange={(event) => {
            if (event.target.checked && !full) add(available);
            else
              setStaged((items) =>
                items.filter(
                  (item) =>
                    !available.some((option) => option.value === item.value),
                ),
              );
          }}
        >
          全选当前结果
        </Checkbox>
        <span className={styles.muted} aria-live="polite">
          已选 {staged.length} 项 · 还可选{' '}
          {Math.max(0, remaining - staged.length)} 项
        </span>
      </div>
      <fieldset className={styles.batchResults} aria-label="收费项目搜索结果">
        {!current ? (
          <Skeleton active paragraph={{ rows: 3 }} />
        ) : current.error ? (
          <Alert
            type="error"
            showIcon
            title={current.error}
            action={
              <Button size="small" onClick={retry}>
                重试
              </Button>
            }
          />
        ) : candidates.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="未找到匹配的收费项目"
          />
        ) : (
          candidates.map((item) => {
            const linked = existing.has(item.value);
            const checked = selected.has(item.value);
            return (
              <Checkbox
                key={item.value}
                className={styles.choice}
                aria-label={`${item.label} · ${item.value}`}
                checked={checked}
                disabled={linked || (!checked && full)}
                onChange={(event) =>
                  event.target.checked ? add([item]) : remove(item.value)
                }
              >
                <span className={styles.option}>
                  <span>
                    <strong>{item.label}</strong>
                    <small>
                      {item.value}
                      {showUnit && item.uom && ` · ${labelFor(item.uom)}`}
                    </small>
                  </span>
                  {linked && <Tag>已关联</Tag>}
                </span>
              </Checkbox>
            );
          })
        )}
      </fieldset>
      {candidates.length === 30 && (
        <div className={styles.muted}>
          仅展示前 30 项，请输入关键词缩小范围。
        </div>
      )}
      {staged.length > 0 && (
        <div className={styles.selection}>
          <div className={styles.batchBar}>
            <span>已选收费项目</span>
            <Button type="link" size="small" onClick={() => setStaged([])}>
              清空已选
            </Button>
          </div>
          <div className={styles.tokens}>
            {staged.map((item) => (
              <Tag
                key={item.value}
                closable
                onClose={(event) => {
                  event.preventDefault();
                  remove(item.value);
                }}
              >
                {item.label} · {item.value}
              </Tag>
            ))}
          </div>
        </div>
      )}
      <div className={styles.batchNote}>
        可多次搜索并保留勾选。加入后可调整数量和计费属性，保存医嘱项目后生效。
      </div>
    </Modal>
  );
}
