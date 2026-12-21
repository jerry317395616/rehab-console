import { BarChartOutlined } from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import { Button, Empty, Progress, Segmented, Space, Tag } from 'antd';
import { useState } from 'react';
import { ClinicalDrawer } from './ClinicalSurface';
import ui from './Collaboration.module.css';
import { decisions, type GoalStatus } from './pathway';

type Item = GoalStatus & {
  name: string;
  title: string;
  target: string;
  goal_type?: string;
  due_on?: string;
};
const groups = ['全部', '长期', '短期'];
const labels = ['已达成', '部分达成', '未达成', '待评价', '评价受限', '已逾期'];
const tones = [
  'success',
  'processing',
  'warning',
  'default',
  'default',
  'error',
];
const rate = (n: number, total: number) =>
  total ? Math.round((n * 100) / total) : null;

export function analyseGoals(goals: Item[], today?: string) {
  const rows = goals.map((g) => {
    const outcome = g.evaluation_restricted
      ? '评价受限'
      : decisions[g.outcome || ''] || '待评价';
    const late =
      !!today &&
      !!g.due_on &&
      g.due_on < today &&
      !g.evaluation_restricted &&
      outcome !== '已达成';
    return { g, outcome, late };
  });
  const counts = labels.map(
    (label) =>
      rows.filter((r) => (label === '已逾期' ? r.late : r.outcome === label))
        .length,
  );
  const reviewed = counts[0] + counts[1] + counts[2];
  return {
    rows,
    counts,
    reviewed,
    achieved: rate(counts[0], reviewed),
    coverage: rate(reviewed, rows.length - counts[4]),
  };
}

export default function GoalAnalysis({
  goals,
  today,
  scope,
  missing = 0,
}: {
  goals: Item[];
  today?: string;
  scope: string;
  missing?: number;
}) {
  const [open, show] = useState(false);
  const [group, choose] = useState('全部');
  const [filter, select] = useState('');
  if (!goals.length && !missing) return null;
  const { counts, rows, reviewed, achieved, coverage } = analyseGoals(
    goals.filter(
      (g) =>
        group === '全部' ||
        (g.goal_type === 'Long Term' ? '长期' : '短期') === group,
    ),
    today,
  );
  const matches = rows.filter(
    (r) => !filter || (filter === '已逾期' ? r.late : r.outcome === filter),
  );
  return (
    <>
      <Button
        icon={<BarChartOutlined aria-hidden />}
        size="small"
        onClick={() => {
          choose('全部');
          select('');
          show(true);
        }}
      >
        目标达成分析
      </Button>
      {open && (
        <ClinicalDrawer
          kind="goal"
          title="目标达成分析"
          size="min(800px, 100vw)"
          open
          onClose={() => show(false)}
        >
          <section className={ui.stack}>
            <div className={ui.bar}>
              <strong>{scope}</strong>
              <Segmented
                options={groups}
                value={group}
                onChange={(v) => {
                  choose(v);
                  select('');
                }}
              />
            </div>
            <ProCard variant="outlined" size="small">
              <div className={ui.pair}>
                {(
                  [
                    ['目标达成率', achieved, counts[0], reviewed],
                    ['评价覆盖率', coverage, reviewed, rows.length - counts[4]],
                  ] as const
                ).map(([title, value, num, den]) => (
                  <div key={title}>
                    <div className={ui.bar}>
                      <strong>{title}</strong>
                      <b className={ui.rate}>
                        {value == null ? '—' : `${value}%`}
                      </b>
                    </div>
                    <Progress
                      percent={value ?? 0}
                      showInfo={false}
                      strokeColor={
                        title === '目标达成率' ? '#23776e' : '#527dae'
                      }
                    />
                    <small>
                      {title === '目标达成率'
                        ? '已达成 / 已评价'
                        : '已评价 / 可核对目标'}
                      {'　'}
                      {num} / {den}
                    </small>
                  </div>
                ))}
              </div>
              <div className={ui.caption}>
                按最新可见的医师评价逐项目统计。部分达成不计入已达成，评价受限的目标不计入两项比率。
                {missing > 0 &&
                  `另有 ${missing} 项关联目标未加载，未纳入分析。`}
              </div>
            </ProCard>
            <div className={ui.filters}>
              {labels.map((label, i) => (
                <Button
                  key={label}
                  aria-pressed={filter === label}
                  type={filter === label ? 'primary' : 'default'}
                  onClick={() => select(label === filter ? '' : label)}
                >
                  {label} <b>{counts[i]}</b>
                </Button>
              ))}
            </div>
            <div className={ui.bar}>
              <strong>
                {filter || '目标明细'} · {matches.length} 项
              </strong>
              {filter && (
                <Button type="link" size="small" onClick={() => select('')}>
                  查看全部目标
                </Button>
              )}
            </div>
            {!matches.length && (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="当前范围内没有匹配的目标"
              />
            )}
            {matches.map(({ g, outcome, late }) => (
              <ProCard key={g.name} variant="outlined" size="small">
                <div className={ui.bar}>
                  <Space wrap>
                    <Tag>{g.goal_type === 'Long Term' ? '长期' : '短期'}</Tag>
                    <strong>{g.title}</strong>
                    <Tag color={tones[labels.indexOf(outcome)]}>{outcome}</Tag>
                    {late && <Tag color="error">已逾期</Tag>}
                  </Space>
                  <small>{g.due_on && `目标日期 ${g.due_on}`}</small>
                </div>
                <p>{g.target}</p>
                {!g.evaluation_restricted && g.evaluation && (
                  <div className={ui.note}>
                    <b>
                      {g.evaluation.observed_at?.slice(0, 10)}　
                      {g.evaluation.observation}
                    </b>
                    {g.evaluation.reason && (
                      <div>原因　{g.evaluation.reason}</div>
                    )}
                    {g.evaluation.recommendations && (
                      <div>后续建议　{g.evaluation.recommendations}</div>
                    )}
                  </div>
                )}
              </ProCard>
            ))}
          </section>
        </ClinicalDrawer>
      )}
    </>
  );
}
