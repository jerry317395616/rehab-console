import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Modal,
  Progress,
  Space,
  Spin,
  Tag,
  Timeline,
} from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get } from '../ChargeCatalog/service';
import ui from './ProgressPanel.module.css';
import * as P from './pathway';

type HistoryResult = {
  patient: string;
  key: string;
  episode: string;
  name: string;
  entries: P.GoalReading[];
  restricted: boolean;
};
export function Indicator({ goal }: { goal: P.GoalStatus }) {
  const m = goal.metric;
  const v = goal.evaluation;
  if (!m) return null;
  return (
    <div className={ui.metric}>
      <div className={ui.header}>
        <b>{m.label}</b>
        <span>
          {m.baseline} → {m.target} {m.unit}
        </span>
      </div>
      {v?.actual != null && v.percent != null ? (
        <>
          <div className={ui.header}>
            <span>
              实测 {v.actual} {m.unit}
            </span>
            <span>量化进度 {v.percent}%</span>
          </div>
          <Progress
            percent={v.percent}
            showInfo={false}
            strokeColor="#137f72"
            size="small"
          />
        </>
      ) : (
        <small>
          {goal.evaluation_restricted
            ? '实测数据暂不可读取'
            : '待复评录入实测值'}
        </small>
      )}
    </div>
  );
}

export function HistoryButton({
  bound,
  episode,
  goal,
}: {
  bound: P.Bound;
  episode?: string;
  goal: P.GoalStatus & { name: string; title: string };
}) {
  const [open, show] = useState(false);
  const [data, load] = useState<HistoryResult>();
  const [error, fail] = useState('');
  const [tick, retry] = useState(0);
  const { patient, key } = bound;
  const { name } = goal;
  useEffect(() => {
    if (!open || !episode) return;
    let active = true;
    load(undefined);
    fail('');
    get<HistoryResult>('goal_followup', 'history', {
      patient,
      key,
      episode,
      name,
    })
      .then((v) => {
        if (!active) return;
        if (
          v.patient !== patient ||
          v.key !== key ||
          v.episode !== episode ||
          v.name !== name
        )
          throw Error();
        load(v);
      })
      .catch((e) => {
        if (active) fail(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [patient, key, episode, name, open, tick]);
  if (!episode || (!goal.evaluation && !goal.evaluation_restricted))
    return null;
  return (
    <>
      <Button type="link" size="small" onClick={() => show(true)}>
        评价记录
      </Button>
      <Modal
        open={open}
        onCancel={() => show(false)}
        footer={null}
        width={640}
        title="目标评价记录"
        styles={{ body: { maxHeight: '70dvh', overflow: 'auto' } }}
      >
        <ProCard size="small" title={goal.title} variant="outlined">
          <div className={ui.muted}>
            患者编号 {patient} · 本次就诊 {key} · 疗程 {episode}
          </div>
          {goal.metric && <Indicator goal={goal} />}
          {error ? (
            <Alert
              type="warning"
              title={error}
              action={<Button onClick={() => retry((n) => n + 1)}>重试</Button>}
            />
          ) : !data ? (
            <Spin />
          ) : (
            <>
              {data.restricted && (
                <Alert
                  type="warning"
                  showIcon
                  title="部分评价依据不可读取或已变更，请核对来源与授权。"
                />
              )}
              {data.entries.length === 0 && !data.restricted && (
                <span>暂无可见的评价记录</span>
              )}
              <Timeline
                className={ui.history}
                items={data.entries.map((e) => ({
                  key: e.id,
                  content: (
                    <>
                      <Space wrap>
                        <b>{e.observed_at.slice(0, 16)}</b>
                        <Tag>{P.decisions[e.outcome] || '待核对'}</Tag>
                        {goal.metric && e.actual != null && (
                          <span>
                            {e.actual} {goal.metric.unit} · {e.percent}%
                          </span>
                        )}
                      </Space>
                      <p>{e.observation}</p>
                      {e.reason && <div>未完全达成原因　{e.reason}</div>}
                      <div>后续建议　{e.recommendations}</div>
                      <small>
                        评价人 {e.actor} · 评估依据 {e.assessment}
                      </small>
                    </>
                  ),
                }))}
              />
            </>
          )}
        </ProCard>
      </Modal>
    </>
  );
}
