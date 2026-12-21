import { ProCard } from '@ant-design/pro-components';
import {
  Button,
  Empty,
  Form,
  Input,
  InputNumber,
  Segmented,
  Space,
  Switch,
  Tag,
} from 'antd';
import { useState } from 'react';
import GoalAnalysis from '../DoctorWorkstation/GoalAnalysis';
import { HistoryButton, Indicator } from '../DoctorWorkstation/GoalProgress';
import { type Diagnosis, diagnosisText } from '../DoctorWorkstation/initial';
import ui from '../DoctorWorkstation/ProgressPanel.module.css';
import * as P from '../DoctorWorkstation/pathway';

export type Goal = P.GoalStatus & {
  goal_type?: string;
  parent?: string;
  baseline_observation?: string;
  method?: string;
  initial_problem?: Diagnosis & {
    score: number;
    scale: string;
    title?: string;
    severity?: string;
  };
  name: string;
  title: string;
  episode: string;
  target: string;
  due_on: string;
};
const required = [{ required: true, message: '请填写此项' }];

export function MetricFields() {
  return (
    <div className={ui.fields}>
      <Form.Item
        label="记录量化指标"
        name="measure"
        valuePropName="checked"
        extra="选填。维持类目标可仅记录文字评价。"
      >
        <Switch aria-label="记录量化指标" />
      </Form.Item>
      <Form.Item noStyle shouldUpdate={(a, b) => a.measure !== b.measure}>
        {({ getFieldValue }) =>
          getFieldValue('measure') ? (
            <div className={ui.numbers}>
              <Form.Item
                name={['metric', 'label']}
                label="指标名称"
                rules={required}
              >
                <Input maxLength={60} placeholder="本次跟踪的指标" />
              </Form.Item>
              <Form.Item
                name={['metric', 'unit']}
                label="计量单位"
                rules={required}
              >
                <Input maxLength={20} placeholder="如米、秒、分" />
              </Form.Item>
              <Form.Item
                name={['metric', 'baseline']}
                label="基线值"
                rules={required}
              >
                <InputNumber precision={6} min={-1e9} max={1e9} />
              </Form.Item>
              <Form.Item
                name={['metric', 'target']}
                label="目标值"
                dependencies={[['metric', 'baseline']]}
                rules={[
                  ...required,
                  ({ getFieldValue }) => ({
                    validator: (_, v) =>
                      v != null && v === getFieldValue(['metric', 'baseline'])
                        ? Promise.reject(Error('目标值须与基线不同'))
                        : Promise.resolve(),
                  }),
                ]}
              >
                <InputNumber precision={6} min={-1e9} max={1e9} />
              </Form.Item>
            </div>
          ) : null
        }
      </Form.Item>
    </div>
  );
}
export default function GoalBoard({
  goals,
  today,
  bound,
  episode,
  split,
  review,
}: {
  goals: Goal[];
  today?: string;
  bound: P.Bound;
  episode: string;
  split?: (goal: Goal) => void;
  review?: (goal: Goal) => void;
}) {
  const [filter, choose] = useState('全部');
  if (!goals.length)
    return (
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description="本疗程暂无康复目标"
      />
    );
  const late = (g: Goal) =>
    !!today &&
    !!g.due_on &&
    g.due_on < today &&
    g.outcome !== 'Achieved' &&
    !g.evaluation_restricted;
  const done = goals.filter(
    (g) => !g.evaluation_restricted && g.outcome === 'Achieved',
  ).length;
  const matches = (g: Goal) =>
    filter === '全部' ||
    (filter === '已达成'
      ? !g.evaluation_restricted && g.outcome === 'Achieved'
      : filter === '已到期'
        ? late(g)
        : !g.outcome && !g.evaluation_restricted);
  const parents = goals.filter((g) => g.goal_type === 'Long Term');
  const children = (g: Goal) =>
    goals.filter((s) => s.parent === g.name && s.goal_type !== 'Long Term');
  const roots = goals.filter(
    (g) =>
      g.goal_type === 'Long Term' || !parents.some((p) => p.name === g.parent),
  );
  const entry = (g: Goal, nested = false) => {
    const subs = children(g);
    return (
      <div className={nested ? ui.child : ui.goal} key={g.name}>
        <div className={ui.header}>
          <Space wrap size={6}>
            <Tag color={g.goal_type === 'Long Term' ? 'blue' : 'cyan'}>
              {g.goal_type === 'Long Term' ? '长期' : '短期'}
            </Tag>
            <strong>{g.title}</strong>
            <Tag
              color={
                g.outcome === 'Achieved'
                  ? 'success'
                  : g.outcome
                    ? 'processing'
                    : 'default'
              }
            >
              {g.evaluation_restricted
                ? '评价待核对'
                : P.decisions[g.outcome || ''] || '待评价'}
            </Tag>
            <span className={late(g) ? ui.warn : ui.muted}>
              {g.due_on} {late(g) ? '已到期' : ''}
            </span>
          </Space>
          <Space wrap size={6}>
            {split && g.goal_type === 'Long Term' && (
              <Button size="small" onClick={() => split(g)}>
                分解短期目标
              </Button>
            )}
            <HistoryButton goal={g} bound={bound} episode={episode} />
            {review && (
              <Button size="small" onClick={() => review(g)}>
                评价目标
              </Button>
            )}
          </Space>
        </div>
        <div className={ui.columns}>
          <div>
            {g.initial_problem?.title && (
              <div className={ui.muted}>
                {diagnosisText(g.initial_problem) && (
                  <span>康复诊断　{diagnosisText(g.initial_problem)}　</span>
                )}
                功能问题　
                {[g.initial_problem.title, g.initial_problem.severity]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            )}
            <div>
              基线　{g.baseline_observation || '—'}
              {g.initial_problem &&
                ` · ${g.initial_problem.scale} ${g.initial_problem.score} 分`}
            </div>
            <div>预期　{g.target}</div>
            {g.method && <div className={ui.muted}>评价方式　{g.method}</div>}
            {g.evaluation && (
              <div className={ui.muted}>
                最近评价　{g.evaluation.observed_at?.slice(0, 16)} ·{' '}
                {g.evaluation.observation}
              </div>
            )}
            {g.parent && !nested && (
              <div className={ui.muted}>上级目标暂不可见</div>
            )}
          </div>
          <Indicator goal={g} />
        </div>
        {!!subs.length && (
          <div className={ui.muted}>
            短期目标达成{' '}
            {
              subs.filter(
                (s) => !s.evaluation_restricted && s.outcome === 'Achieved',
              ).length
            }{' '}
            / {subs.length}
          </div>
        )}
      </div>
    );
  };
  return (
    <ProCard size="small" ghost>
      <div className={ui.header}>
        <Space wrap>
          <GoalAnalysis
            goals={goals}
            today={today}
            scope={`当前疗程 · ${episode}`}
          />
          <b>
            已达成 {done} / {goals.length} 项
          </b>
          <span className={ui.muted}>
            按医师评价统计 · 已到期 {goals.filter(late).length} 项
          </span>
        </Space>
        <Segmented
          options={['全部', '待评价', '已到期', '已达成']}
          value={filter}
          onChange={choose}
        />
      </div>
      {goals.some((g) => g.metric) && (
        <p className={ui.muted}>
          量化进度表示从基线向目标的变化，限 0% 至 100%。达成结论由医师确认。
        </p>
      )}
      {roots.map((g) => {
        const subs = children(g).filter(matches);
        if (!matches(g) && !subs.length) return null;
        return (
          <section className={ui.group} key={g.name}>
            {matches(g) ? (
              entry(g)
            ) : (
              <strong className={ui.parent}>上级目标 · {g.title}</strong>
            )}
            {subs.map((s) => entry(s, true))}
          </section>
        );
      })}
      {!goals.some(matches) && (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="当前筛选下暂无目标"
        />
      )}
    </ProCard>
  );
}
