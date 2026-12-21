import { ArrowLeftOutlined, ReloadOutlined } from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import { App, Button, Empty, Pagination, Tabs, Tag } from 'antd';
import { useEffect, useState } from 'react';
import {
  ClinicalDrawer,
  confirmProps,
} from '../DoctorWorkstation/ClinicalSurface';
import type { Activity, Context } from '../PatientOutcome/service';
import OutpatientPlan from './OutpatientPlan';
import * as S from './outpatient';
import { Load } from './shared';
import css from './styles.module.css';

export default function OutpatientInbox({ close }: { close: () => void }) {
  const { modal } = App.useApp();
  const [selected, choose] = useState<Context>();
  const [state, mark] = useState<Activity>('idle');
  const [bucket, filter] = useState<S.Bucket>('due');
  const [page, turn] = useState(1);
  const [tick, reload] = useState(0);
  function leave(back = false) {
    if (state === 'saving') return;
    const go = () => {
      mark('idle');
      if (back) choose(undefined);
      else close();
    };
    if (state === 'dirty')
      modal.confirm({
        ...confirmProps,
        title: '放弃未保存的随访内容？',
        okText: '放弃修改',
        cancelText: '继续编辑',
        onOk: go,
      });
    else go();
  }
  useEffect(() => {
    if (state === 'idle') return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [state]);
  return (
    <ClinicalDrawer
      open
      title="门诊随访"
      kind="handoff"
      size="min(960px, 100vw)"
      mask={{ closable: false }}
      closable={state !== 'saving'}
      onClose={() => leave()}
      extra={
        selected ? (
          <Button
            icon={<ArrowLeftOutlined aria-hidden />}
            disabled={state === 'saving'}
            onClick={() => leave(true)}
          >
            返回待办
          </Button>
        ) : (
          <Button
            icon={<ReloadOutlined aria-hidden />}
            onClick={() => reload((x) => x + 1)}
          >
            刷新待办
          </Button>
        )
      }
    >
      {selected ? (
        <OutpatientPlan scope={selected} report={mark} />
      ) : (
        <Load
          key={JSON.stringify([bucket, page, tick])}
          read={() => S.pending(bucket, page)}
        >
          {(data) => {
            function change(v: S.Bucket) {
              filter(v);
              turn(1);
            }
            const metrics: [S.Bucket, string][] = [
              ['overdue', '已逾期'],
              ['today', '今日到期'],
              ['week', '未来 7 天'],
              ['revisit', '待核对复诊'],
            ];
            const tabs: [S.Bucket, string][] = [
              ['due', '今日及逾期'],
              ['draft', '计划草稿'],
              ['active', '执行中'],
              ['history', '已结束'],
              ['all', '全部'],
            ];
            return (
              <div className={css.stack}>
                <div className={css.nav}>
                  <strong>本人门诊疗程</strong>
                  <span>按计划计数 · 医院日期 {data.today}</span>
                </div>
                <div className={css.dueStats}>
                  {metrics.map(([key, label]) => (
                    <button
                      type="button"
                      key={key}
                      aria-pressed={key === bucket}
                      onClick={() => change(key)}
                    >
                      <span>{label}</span>
                      <b>{data.counts[key]}</b>
                    </button>
                  ))}
                </div>
                <ProCard variant="outlined" size="small">
                  <Tabs
                    activeKey={bucket}
                    items={[
                      ...tabs,
                      ...metrics.filter(([key]) => key === bucket),
                    ].map(([key, label]) => ({
                      key,
                      label: `${label} ${data.counts[key]}`,
                    }))}
                    onChange={(key) => change(key as S.Bucket)}
                  />
                  {data.rows.map((r) => (
                    <button
                      type="button"
                      key={r.episode}
                      className={css.row}
                      onClick={() =>
                        choose({
                          patient: r.patient,
                          encounter: r.encounter,
                          episode: r.episode,
                        })
                      }
                    >
                      <div>
                        <strong>{r.patient_name}</strong>
                        <small>
                          {r.patient} · {r.company}
                        </small>
                      </div>
                      <div>
                        {r.course}
                        <small>{r.episode}</small>
                      </div>
                      <div>
                        {r.due_on && <small>联系 {r.due_on}</small>}
                        {r.revisit_on && <small>复诊 {r.revisit_on}</small>}
                      </div>
                      <span>
                        <Tag color={r.status === 'Active' ? 'cyan' : 'default'}>
                          {S.status[r.status]}
                        </Tag>
                      </span>
                    </button>
                  ))}
                  {!data.rows.length && (
                    <Empty
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                      description="当前没有符合条件的门诊随访"
                    >
                      <small>
                        在已结案的门诊疗程中，进入「接诊随访 →
                        门诊随访计划」建立草稿。
                      </small>
                    </Empty>
                  )}
                  {data.total > data.page_size && (
                    <Pagination
                      current={page}
                      total={data.total}
                      pageSize={data.page_size}
                      onChange={(v) => turn(v)}
                      showSizeChanger={false}
                    />
                  )}
                </ProCard>
              </div>
            );
          }}
        </Load>
      )}
    </ClinicalDrawer>
  );
}
