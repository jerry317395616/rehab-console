import {
  CheckSquareOutlined,
  DownOutlined,
  UpOutlined,
} from '@ant-design/icons';
import { Button, Checkbox, Tag } from 'antd';
import { createContext, useContext, useState } from 'react';
import ui from './OrderBatch.module.css';
import type { PendingItem } from './OrderTables';
import { checkOrders } from './orderChecks';
import type { Plan, PlanLine } from './pathway';
import type { Choice, OrderRow } from './service';

export const PendingPrescription = createContext<PendingItem[]>([]);

export default function PlanBatch({
  plan,
  today,
  care,
  choices,
  records,
  busy,
  issue,
}: {
  plan: Plan;
  today: string;
  care: string;
  choices: Choice[];
  records?: OrderRow[];
  busy: boolean;
  issue: (items: PlanLine[]) => void;
}) {
  const pending = useContext(PendingPrescription);
  const [manual, toggle] = useState<boolean>();
  const [selection, choose] = useState<number[]>();
  const range =
    care === 'Bedside' ? '床旁' : care === 'Inpatient' ? '住院' : '门诊';
  const slots = 30 - pending.length;
  const incompatible = pending.some((p) => p.item.kind !== 'Treatment');
  const entries = plan.content.items.map((item, index) => {
    const number = index + 1;
    const choice = choices.find((c) => c.value === item.therapy_type);
    const reason = item.linked
      ? '已关联医嘱'
      : item.reuse_order
        ? '已复用'
        : item.ends_on < today
          ? '有效期已过'
          : !choice
            ? `${range}不可开立`
            : pending.some(
                  (p) =>
                    p.item.plan_ref?.plan === plan.name &&
                    p.item.plan_ref.line === number,
                )
              ? '已在待开清单'
              : '';
    const conflicts = reason
      ? []
      : checkOrders(
          {
            kind: 'Treatment',
            therapy_type: item.therapy_type,
            start_date: item.starts_on,
            end_date: item.ends_on,
          },
          pending.map((p) => p.item),
          records,
        );
    return {
      item,
      number,
      reason,
      conflicts,
      label: choice?.label || item.therapy_type,
    };
  });
  const available = entries.filter((row) => !row.reason);
  const expanded = manual ?? (slots > 0 && available.length > slots);
  const chosen = available.filter((row) =>
    selection ? selection.includes(row.number) : available.length <= slots,
  );
  const over = chosen.length > slots;
  if (
    entries.length < 2 ||
    !entries.some((r) => !r.reason || r.reason === '已在待开清单')
  )
    return null;
  const all = chosen.length === available.length && !!chosen.length;
  const disabled = incompatible || slots <= 0 || busy;
  const hint = incompatible
    ? '请先处理待开的评估医嘱'
    : slots <= 0
      ? '待开清单已满，请先处理待开医嘱'
      : !available.length
        ? '没有可新增的项目'
        : available.length > slots
          ? `清单还可加入 ${slots} 项，请勾选本次项目`
          : '逐项核对频次、风险和医嘱内容后再下达';
  return (
    <section className={ui.batch} aria-label={`${range}批量开立`}>
      <div className={ui.bar}>
        <Button
          type="text"
          icon={<CheckSquareOutlined aria-hidden />}
          aria-expanded={expanded}
          onClick={() => toggle(!expanded)}
        >
          {range} · 选择项目 {chosen.length}/{available.length}
          {expanded ? <UpOutlined aria-hidden /> : <DownOutlined aria-hidden />}
        </Button>
        <Button
          type="primary"
          disabled={disabled || !chosen.length || over}
          onClick={() => issue(chosen.map((e) => e.item))}
        >
          {care === 'Outpatient' ? '' : range}批量开立 · {chosen.length} 项
        </Button>
      </div>
      <div className={ui.hint}>
        {hint}
        {entries.length > available.length &&
          `，已排除 ${entries.length - available.length} 项`}
      </div>
      {expanded && (
        <>
          <div className={ui.bar}>
            <Checkbox
              checked={all}
              disabled={
                disabled || !available.length || available.length > slots
              }
              indeterminate={!!chosen.length && !all}
              onChange={(e) =>
                choose(e.target.checked ? available.map((a) => a.number) : [])
              }
            >
              全选可开项目
            </Checkbox>
            <Button
              type="link"
              size="small"
              disabled={busy || !chosen.length}
              onClick={() => choose([])}
            >
              清空选择
            </Button>
          </div>
          <div className={ui.lines}>
            {entries.map(({ number, item, reason, label, conflicts }) => {
              const checked = chosen.some((e) => e.number === number);
              return (
                <div key={number} className={ui.line}>
                  <Checkbox
                    checked={checked}
                    aria-label={`第 ${number} 项 ${label}`}
                    disabled={
                      disabled ||
                      !!reason ||
                      (!checked && chosen.length >= slots)
                    }
                    onChange={(e) =>
                      choose([
                        ...chosen
                          .filter((a) => a.number !== number)
                          .map((a) => a.number),
                        ...(e.target.checked ? [number] : []),
                      ])
                    }
                  >
                    <strong>
                      {number}. {label}
                    </strong>
                  </Checkbox>
                  {reason ? (
                    <Tag>{reason}</Tag>
                  ) : conflicts.length ? (
                    <Tag color="orange">已有同项目时段重叠</Tag>
                  ) : null}
                  <small>
                    {item.starts_on} 至 {item.ends_on} · {item.frequency} ·{' '}
                    {item.sessions} 次 · {item.purpose}
                  </small>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
