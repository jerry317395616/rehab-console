import { FileSearchOutlined, ReloadOutlined } from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import { Alert, App, Button, Select, Space, Spin, Tag } from 'antd';
import { useEffect, useState } from 'react';
import { diff } from '../AssessmentProgress/model';
import { errorMessage } from '../ChargeCatalog/feedback';
import { confirmProps } from '../DoctorWorkstation/ClinicalSurface';
import { decisions } from '../DoctorWorkstation/pathway';
import styles from './closure.module.css';
import * as S from './service';

type Props = {
  scope: S.Context;
  value: S.Workspace;
  draft: S.Summary;
  initialAssessment?: string;
  reference?: S.Reference;
  disabled: boolean;
  append: (parts: Partial<S.Summary>, ref?: S.Reference) => void;
};
const fields = Object.keys(S.summaryLabels) as (keyof S.Summary)[];

function excerpts(data: S.Facts) {
  const { current, baseline, previous, title } = data.comparison;
  const assessment = [
    `${title} · 终评 ${current.at.slice(0, 16)}（${current.name}）${current.score} 分`,
    baseline &&
      `初评 ${baseline.at.slice(0, 10)} ${baseline.score} 分（${baseline.name}），终评较初评 ${diff(baseline.score, current.score)} 分`,
    previous &&
      `中评 ${previous.at.slice(0, 10)} ${previous.score} 分（${previous.name}），终评较中评 ${diff(previous.score, current.score)} 分`,
  ]
    .filter(Boolean)
    .join('，');
  const goals = data.goals.flatMap((g) =>
    !g.restricted &&
    g.reading?.assessment === current.name &&
    decisions[g.reading.outcome]
      ? [`${g.title} · ${decisions[g.reading.outcome]}`]
      : [],
  );
  const counts = Object.entries(decisions).flatMap(([key, label]) => {
    const count = data.goals.filter(
      (g) =>
        !g.restricted &&
        g.reading?.assessment === current.name &&
        g.reading.outcome === key,
    ).length;
    return count ? [label + ' ' + count + ' 项'] : [];
  });
  const projects = new Map<string, number>();
  for (const item of data.sessions)
    projects.set(item.project, 1 + (projects.get(item.project) || 0));
  const treatment = data.sessions.length
    ? `本疗程可见的已提交治疗记录（${data.sessions[0].at.slice(0, 10)} 至 ${data.sessions.at(-1)?.at.slice(0, 10)}）${[...projects].map(([title, n]) => `${title} ${n} 次`).join('、')}`
    : '';
  return {
    assessment,
    goals: goals.length
      ? `终评（${current.name}）目标评价　可见评价 ${goals.length}/${data.goals.length} 项，${counts.join('、')}\n${goals.join('、')}`
      : '',
    treatment,
  };
}

export default function SummaryEvidence({
  scope,
  value,
  draft,
  reference,
  initialAssessment,
  disabled,
  append,
}: Props) {
  const { message, modal } = App.useApp();
  const [insert, setInsert] = useState<{
    before: S.Summary;
    after: Partial<S.Summary>;
  }>();
  function undo() {
    if (!insert || !reference || disabled) return;
    modal.confirm({
      ...confirmProps,
      title: '撤回本次追加的资料？',
      content:
        '恢复未改动栏目的原文。手动修改过的栏目会保留，请逐项核对其中的引用文字。已保存的来源不会移除。',
      okText: '确认撤回',
      cancelText: '取消',
      onOk: () => {
        const restore: Partial<S.Summary> = {};
        for (const k of fields) {
          if (insert.after[k] !== undefined && draft[k] === insert.after[k])
            restore[k] = insert.before[k];
        }
        append(restore);
        setInsert(undefined);
      },
    });
  }
  const { patient, encounter, episode } = scope;
  const reports =
    value.assessments?.filter(
      (a) => a.stage === 'Final' && a.linked && a.validity === 'Current',
    ) || [];
  const [selection, choose] = useState(
    initialAssessment || (reports.length === 1 ? reports[0].name : undefined),
  );
  const selected = reports.find((a) => a.name === selection);
  const name = selected?.name;
  const score = selected?.total_score;
  const [tick, reload] = useState(0);
  const [data, set] = useState<S.Facts>();
  const [error, fail] = useState('');
  useEffect(() => {
    let active = true;
    set(undefined);
    fail('');
    if (!name) return;
    S.facts({ patient, encounter, episode }, name)
      .then((r) => {
        if (!active) return;
        const c = r?.comparison;
        if (
          r?.patient !== patient ||
          r.key !== encounter ||
          r.episode !== episode ||
          r.assessment !== name ||
          !r.stamp ||
          !c?.title ||
          c.current?.name !== name ||
          !c.current.at ||
          !Number.isFinite(c.current.score) ||
          (score != null && score !== c.current.score) ||
          [c.baseline, c.previous].some(
            (p) =>
              p &&
              (!p.name ||
                !Number.isFinite(p.score) ||
                !p.at ||
                p.at >= c.current.at),
          ) ||
          !Array.isArray(r.goals) ||
          r.goals.some((g) => g.reading && g.reading.assessment !== name) ||
          !Array.isArray(r.sessions) ||
          r.sessions.some((s) => !s.at || !s.project || !s.name)
        )
          throw new Error('来源已变化，请重新核对疗程与终评。');
        set(r);
      })
      .catch((e) => {
        if (active) fail(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [patient, encounter, episode, name, score, tick]);
  const complete = fields.filter((k) => draft[k]?.trim());
  const facts = data && data.assessment === name ? data : undefined;
  const parts = facts && excerpts(facts);
  const changed = !!reference && !!facts && facts.stamp !== reference.stamp;
  function copy() {
    if (!facts || !parts || disabled) return;
    const updates: Partial<S.Summary> = {};
    for (const k of Object.keys(parts) as (keyof typeof parts)[]) {
      if (!parts[k] || draft[k]?.includes(parts[k])) continue;
      const combined = [draft[k], parts[k]].filter(Boolean).join('\n');
      if (combined.length > 8000) {
        message.error(`追加后“${S.summaryLabels[k]}”超过 8000 字，请先精简。`);
        return;
      }
      updates[k] = combined;
    }
    setInsert({ before: draft, after: updates });
    append(updates, { name: facts.assessment, stamp: facts.stamp });
    message.success('已保留原文，请核对小结再保存。');
  }
  return (
    <ProCard
      size="small"
      variant="outlined"
      title={
        <Space>
          <FileSearchOutlined />
          终评与治疗资料
        </Space>
      }
      className={styles.card}
      extra={
        <Tag color="cyan">
          小结已填 {complete.length} / {fields.length} 项
        </Tag>
      }
    >
      {reference && insert && (
        <div className={styles.header}>
          <span>待保存引用 · {reference.name}</span>
          <Button type="link" size="small" disabled={disabled} onClick={undo}>
            撤回本次追加
          </Button>
        </div>
      )}
      {reports.length > 0 && (
        <div className={styles.tools}>
          <Select
            className={styles.select}
            aria-label="小结引用终评"
            placeholder="选择已关联的终评"
            value={name}
            disabled={disabled || !!reference}
            onChange={(v) => {
              choose(v);
              set(undefined);
              fail('');
            }}
            options={reports.map((r) => ({
              value: r.name,
              label: [
                r.assessed_at?.slice(0, 16),
                r.template_name_snapshot || r.assessment_template,
                r.name,
              ]
                .filter(Boolean)
                .join(' · '),
            }))}
          />
          <Button
            icon={<ReloadOutlined aria-hidden />}
            disabled={!name || disabled}
            onClick={() => {
              set(undefined);
              reload((v) => v + 1);
            }}
          >
            刷新来源
          </Button>
        </div>
      )}
      {!name ? (
        <div className={styles.hint}>
          {selection
            ? '所选终评不可用，请重新核对关联和权限。'
            : reports.length
              ? '请选择本次小结的终评依据。'
              : '暂无可引用的有效终评，可先手动填写小结。'}
        </div>
      ) : error ? (
        <Alert
          showIcon
          type="warning"
          title="暂时无法引用，请重新核对终评和疗程"
          description={error}
        />
      ) : !facts || !parts ? (
        <Spin />
      ) : (
        <>
          <div className={styles.excerpts}>
            <span>评估发现</span>
            <strong>{parts.assessment}</strong>
            <span>目标达成</span>
            <div>{parts.goals || '暂无引用该终评的可见目标评价'}</div>
            <span>治疗经过</span>
            <div>{parts.treatment || '暂无可见的已提交治疗记录'}</div>
          </div>
          {(facts.limited || facts.goals.some((g) => g.restricted)) && (
            <Alert
              showIcon
              type="warning"
              title="部分资料受限，请核对可见内容。"
            />
          )}
          {changed && (
            <Alert
              showIcon
              type="warning"
              title="来源已变化，请核对原文并手动修订，再确认新来源。"
            />
          )}
          <div className={styles.header}>
            <span>仅引用可见资料，疗效判断与后续安排由医师填写。</span>
            {changed ? (
              <Button
                disabled={disabled}
                onClick={() =>
                  append({}, { name: facts.assessment, stamp: facts.stamp })
                }
              >
                已修订，更新引用依据
              </Button>
            ) : (
              <Button
                type="primary"
                ghost
                disabled={!!reference || disabled}
                onClick={copy}
              >
                {reference ? '已加入本次草稿' : '追加到小结'}
              </Button>
            )}
          </div>
        </>
      )}
    </ProCard>
  );
}
