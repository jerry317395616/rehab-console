import { DiffOutlined, ReloadOutlined } from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import { Alert, Button, Collapse, Modal, Space, Spin, Switch, Tag } from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get } from '../ChargeCatalog/service';
import ui from './CourseJourney.module.css';
import { type Impact, LinkedArrangements, planState } from './PlanControl';
import type * as P from './pathway';
import { comparePlans } from './planChanges';
import type { Choice } from './service';

type Props = { data: P.Pathway; plan: P.Plan; projects: Choice[] };
type Pair = P.Bound & {
  episode: string;
  before: P.Plan;
  after: P.Plan;
  orders: Impact['orders'];
  now: string;
};
type Fields = ReturnType<typeof comparePlans>['overview'];

function Comparison({
  before,
  after,
  data,
  projects,
  from,
  to,
}: Pick<Props, 'data' | 'projects'> & {
  before: P.PlanForm;
  after: P.PlanForm;
  from: string;
  to: string;
}) {
  const [all, toggle] = useState(false);
  const { overview, items } = comparePlans(before, after, data, projects);
  const changes = items.filter((i) => i.action !== '未变');
  function table(caption: string, values: Fields) {
    const rows = values.filter((v) => all || v.changed);
    return rows.length ? (
      <table aria-label={caption} className={ui.grid}>
        <thead>
          <tr>
            <th scope="col">{caption}</th>
            <th scope="col">{from}</th>
            <th scope="col">{to}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} data-change={row.changed}>
              <th scope="row">{row.label}</th>
              <td>{row.before || '—'}</td>
              <td>{row.after || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : null;
  }
  return (
    <div className={ui.compare}>
      <div className={ui.bar}>
        <Space wrap size={6}>
          <strong>
            方案信息变更 {overview.filter((x) => x.changed).length} 项
          </strong>
          <span>治疗项目</span>
          {(['新增', '修改', '移除'] as const).map((a, i) => (
            <Tag key={a} color={['green', 'blue', 'orange'][i]}>
              {a} {changes.filter((x) => x.action === a).length}
            </Tag>
          ))}
        </Space>
        <span className={ui.toggle}>
          显示未变项{' '}
          <Switch
            size="small"
            checked={all}
            onChange={toggle}
            aria-label="显示未变项"
          />
        </span>
      </div>
      {after.reason && (
        <div className={ui.reason}>
          <strong>调整原因</strong>　{after.reason}
        </div>
      )}
      {items.some((x) => x.ambiguous) && (
        <Alert
          type="warning"
          showIcon
          title="同一项目有多条安排，无法逐一对应的条目分列为移除和新增，请核对。"
        />
      )}
      {!changes.length && !overview.some((v) => v.changed) && (
        <div>与上一版的可见方案信息、治疗安排一致。</div>
      )}
      {table('方案信息', overview)}
      {(all ? items : changes).map((item) => (
        <section key={`${item.old}-${item.next}`}>
          <div className={ui.project}>
            <Tag
              color={
                (
                  {
                    新增: 'green',
                    移除: 'orange',
                    修改: 'blue',
                    未变: 'default',
                  } as Record<string, string>
                )[item.action]
              }
            >
              {item.action}
            </Tag>
            <b>{item.project}</b>
            <span>
              {[
                item.old && `原第 ${item.old} 项`,
                item.next && `现第 ${item.next} 项`,
              ]
                .filter(Boolean)
                .join(' → ')}
            </span>
          </div>
          {table('治疗安排', item.values)}
        </section>
      ))}
      <div className={ui.hint}>
        仅比较方案内容。已有医嘱和预约继续按原安排执行，停嘱或改约需另行确认。
      </div>
    </div>
  );
}

function Saved({ plan, data, projects }: Props) {
  const { patient, key, focus: episode } = data;
  const [pair, set] = useState<Pair>();
  const [warning, fail] = useState('');
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    set(undefined);
    fail('');
    get<Pair>('course_journey', 'compare', {
      patient,
      key,
      episode,
      name: plan.name,
      modified: plan.modified,
    })
      .then((v) => {
        if (!active) return;
        if (
          !episode ||
          v?.patient !== patient ||
          v.key !== key ||
          v.episode !== episode ||
          v.after?.name !== plan.name ||
          v.after.modified !== plan.modified ||
          v.before?.name !== plan.previous ||
          v.after.previous !== v.before.name ||
          v.after.revision <= v.before.revision ||
          !Array.isArray(v.orders)
        ) {
          fail('方案版本或疗程已变化，请刷新方案后核对。');
          return;
        }
        set(v);
      })
      .catch((e) => {
        if (active) fail(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [
    patient,
    key,
    episode,
    plan.name,
    plan.modified,
    plan.previous,
    revision,
  ]);
  const retry = (
    <Button
      size="small"
      icon={<ReloadOutlined />}
      onClick={() => refresh((r) => r + 1)}
    >
      刷新对比
    </Button>
  );
  if (warning)
    return (
      <Alert
        showIcon
        type="warning"
        title="暂时无法对比上一版"
        description={[
          warning,
          plan.content.reason && `调整原因　${plan.content.reason}`,
        ]
          .filter(Boolean)
          .join(' ')}
        action={retry}
      />
    );
  if (!pair) return <Spin size="small" />;
  const header = (p: P.Plan) => `第 ${p.revision} 版 · ${planState(p.status)}`;
  return (
    <ProCard
      size="small"
      title={`${header(pair.before)} → ${header(pair.after)}`}
      extra={retry}
    >
      <Comparison
        data={data}
        projects={projects}
        before={pair.before.content}
        after={pair.after.content}
        from={header(pair.before)}
        to={header(pair.after)}
      />
      <LinkedArrangements links={pair.orders} title="上一版关联医嘱与预约" />
      <div className={ui.hint}>
        核对时间 {pair.now.slice(0, 16)} · 仅列出上一版直接关联及复用的医嘱
      </div>
    </ProCard>
  );
}

export default function PlanComparison({
  decision,
  ...props
}: Props & { decision: boolean }) {
  if (!props.plan.previous) return null;
  return (
    <Collapse
      size="small"
      destroyOnHidden
      defaultActiveKey={decision ? ['pair'] : []}
      items={[
        {
          key: 'pair',
          label: (
            <Space>
              <DiffOutlined />
              对比上一版
            </Space>
          ),
          children: <Saved {...props} />,
        },
      ]}
    />
  );
}

export function DraftComparison({
  data,
  plan,
  projects,
  after,
  close,
}: Props & { after: P.PlanForm; close: () => void }) {
  return (
    <Modal
      open
      title="调整预览 · 尚未保存"
      width={840}
      onCancel={close}
      footer={
        <Button type="primary" onClick={close}>
          返回编辑
        </Button>
      }
      styles={{ body: { maxHeight: '68dvh', overflow: 'auto' } }}
    >
      <div className={ui.hint}>
        患者编号 {data.patient}　就诊 {data.key}　疗程 {data.focus}
      </div>
      <Comparison
        before={plan.content}
        after={after}
        data={data}
        projects={projects}
        from={`第 ${plan.revision} 版`}
        to="本次填写"
      />
    </Modal>
  );
}
