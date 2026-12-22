import { AuditOutlined, ReloadOutlined } from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Drawer,
  Empty,
  Flex,
  Input,
  Radio,
  Spin,
  Tag,
  Typography,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get, post } from '../ChargeCatalog/service';

type Row = { name: string; company: string; author: string; submitted: string };
type Review = {
  name: string;
  company: string;
  author: string;
  encounter: string;
  department: string;
  title: string;
  revision: number;
  modified: string;
  starts_on: string;
  ends_on: string;
  review_on: string;
  clinical_note?: string;
  note?: string;
  goals: {
    name: string;
    title: string;
    target: string;
    baseline_observation: string;
    method: string;
    due_on: string;
  }[];
  reports: { name: string; title: string; score: number; at: string }[];
  items: {
    therapy_type: string;
    sessions: number;
    minutes: number;
    frequency: string;
    team_name: string;
    starts_on: string;
    ends_on: string;
    review_on?: string;
    purpose: string;
    resource: string;
    responsible_role: string;
    goal_ids?: string[];
  }[];
};
const api = 'plan_review_inbox';
const title = '待我复核的方案';
const roles: Record<string, string> = {
  'Rehab Therapist': '康复治疗师',
  'Rehab Physician': '开单医师',
  'Rehab Nurse': '护士',
};

export default function PlanReviewInbox({ disabled }: { disabled: boolean }) {
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Row[]>([]);
  const [detail, setDetail] = useState<Review>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [decision, setDecision] = useState('');
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const seq = useRef(0);
  const last = useRef<{ key: string; id: string } | undefined>(undefined);
  const busy = useRef(false);

  async function load(row?: Row) {
    const request = ++seq.current;
    setDetail(undefined);
    setNote('');
    setConfirmed(false);
    setDecision('');
    setError('');
    setLoading(true);
    try {
      if (row) {
        const packet = await get<Review>(api, 'detail', { name: row.name });
        if (request !== seq.current) return;
        if (packet.name !== row.name || packet.company !== row.company)
          throw new Error('方案已变化，请刷新列表。');
        setDetail(packet);
      } else {
        const rows = await get<Row[]>(api, 'pending');
        if (request === seq.current) setItems(rows);
      }
    } catch (e) {
      if (request === seq.current) {
        setItems([]);
        setError(errorMessage(e));
      }
    } finally {
      if (request === seq.current) setLoading(false);
    }
  }
  useEffect(() => {
    void load();
    return () => {
      seq.current += 1;
    };
  }, []);
  async function submit() {
    if (
      disabled ||
      busy.current ||
      !detail ||
      !decision ||
      !confirmed ||
      !note.trim()
    )
      return;
    const fields = {
      name: detail.name,
      modified: detail.modified,
      decision,
      note: note.trim(),
      confirmed,
    };
    const key = JSON.stringify(fields);
    if (last.current?.key !== key)
      last.current = { key, id: crypto.randomUUID() };
    busy.current = true;
    setSaving(true);
    setError('');
    try {
      const result = await post<{ name: string; status: string }>(
        api,
        'review',
        { ...fields, request: last.current.id },
      );
      if (
        result.name !== fields.name ||
        result.status !== (decision === 'approve' ? 'Effective' : 'Returned')
      )
        throw new Error('请刷新后核对复核结果。');
      message.success(
        decision === 'approve'
          ? '方案已生效，治疗医嘱需另行下达'
          : '方案已退回修改',
      );
      setItems([]);
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }
  return (
    <>
      <Button
        type="text"
        disabled={disabled}
        icon={<AuditOutlined />}
        onClick={() => {
          setOpen(true);
          void load();
        }}
      >
        {title}
        {items.length > 0 && ' ' + items.length}
      </Button>
      <Drawer
        open={open}
        title={title}
        size="min(780px, 100vw)"
        destroyOnHidden
        onClose={() => {
          if (!busy.current) {
            seq.current += 1;
            setOpen(false);
            setDetail(undefined);
          }
        }}
        closable={!saving}
        mask={{ closable: false }}
        extra={
          detail ? (
            <Button disabled={saving} onClick={() => void load()}>
              返回列表
            </Button>
          ) : (
            <Button
              disabled={loading}
              icon={<ReloadOutlined />}
              onClick={() => void load()}
            >
              刷新
            </Button>
          )
        }
        footer={
          detail ? (
            <Flex justify="end" gap={8}>
              <Button
                disabled={disabled || !confirmed || !decision || !note.trim()}
                loading={saving}
                type="primary"
                onClick={submit}
              >
                {decision === 'approve'
                  ? '确认同意并生效'
                  : decision === 'return'
                    ? '确认退回修改'
                    : '提交复核意见'}
              </Button>
            </Flex>
          ) : null
        }
      >
        <Flex vertical gap={14}>
          {error && (
            <Alert
              showIcon
              type="warning"
              title={error}
              description="请重新核对方案版本和个人复核授权。"
            />
          )}
          {loading ? (
            <Spin />
          ) : detail ? (
            <>
              <ProCard
                variant="outlined"
                size="small"
                title={detail.title}
                extra={<Tag color="cyan">第 {detail.revision} 版</Tag>}
              >
                <Flex vertical gap={6}>
                  <strong>
                    {detail.company} · {detail.department} · 送审医师{' '}
                    {detail.author}
                  </strong>
                  <Typography.Text type="secondary">
                    就诊号 {detail.encounter}　方案号 {detail.name}
                  </Typography.Text>
                  <div>
                    {detail.starts_on} 至 {detail.ends_on}　复评{' '}
                    {detail.review_on}
                  </div>
                  {detail.clinical_note && <div>{detail.clinical_note}</div>}
                  {detail.note && <div>送审说明　{detail.note}</div>}
                </Flex>
              </ProCard>
              <ProCard variant="outlined" size="small" title="目标与初评摘要">
                <Flex vertical gap={12}>
                  {detail.goals.map((g) => (
                    <div key={g.name}>
                      <strong>{g.title}</strong>　{g.due_on}
                      <div>基线　{g.baseline_observation}</div>
                      <div>预期　{g.target}</div>
                      <div>评价　{g.method}</div>
                    </div>
                  ))}
                  {detail.reports.map((r) => (
                    <div key={r.name}>
                      <Tag color="blue">{r.score} 分</Tag>
                      {r.title}　{r.at}
                      <div>
                        <Typography.Text type="secondary">
                          {r.name}
                        </Typography.Text>
                      </div>
                    </div>
                  ))}
                </Flex>
              </ProCard>
              {detail.items.map((i) => (
                <ProCard
                  variant="outlined"
                  size="small"
                  key={`${i.therapy_type}:${i.starts_on}:${i.ends_on}:${i.team_name}`}
                  title={i.therapy_type}
                  extra={
                    <Tag>
                      {i.sessions} 次 · {i.minutes} 分钟/次
                    </Tag>
                  }
                >
                  <Flex vertical gap={6}>
                    <strong>
                      {i.frequency}　{i.starts_on} 至 {i.ends_on}
                    </strong>
                    <div>
                      {i.team_name} ·{' '}
                      {roles[i.responsible_role] || i.responsible_role}
                    </div>
                    <div>目的　{i.purpose}</div>
                    <div>资源　{i.resource}</div>
                    {!!i.goal_ids?.length && (
                      <div>
                        目标　
                        {detail.goals
                          .filter((g) => i.goal_ids?.includes(g.name))
                          .map((g) => g.title)
                          .join('、')}
                      </div>
                    )}
                    {i.review_on && <div>项目复评　{i.review_on}</div>}
                  </Flex>
                </ProCard>
              ))}
              <ProCard variant="outlined" size="small" title="复核意见">
                <Flex vertical gap={12}>
                  <Radio.Group
                    disabled={saving}
                    value={decision}
                    onChange={(e) => {
                      setDecision(e.target.value);
                      setConfirmed(false);
                    }}
                    options={[
                      { label: '同意并生效', value: 'approve' },
                      { label: '退回修改', value: 'return' },
                    ]}
                  />
                  <Input.TextArea
                    aria-label="复核意见"
                    disabled={saving}
                    value={note}
                    rows={3}
                    maxLength={2000}
                    placeholder="填写本次复核意见或具体修改要求"
                    onChange={(e) => {
                      setNote(e.target.value);
                      setConfirmed(false);
                    }}
                  />
                  <Checkbox
                    disabled={saving || !decision || !note.trim()}
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  >
                    已核对就诊号、方案版本、评定摘要及复核意见
                  </Checkbox>
                  <Typography.Text type="secondary">
                    本次仅办理指定方案。方案通过后，接诊医师仍须单独下达治疗医嘱。
                  </Typography.Text>
                </Flex>
              </ProCard>
            </>
          ) : (
            !error &&
            (items.length ? (
              items.map((row) => (
                <ProCard
                  variant="outlined"
                  size="small"
                  key={row.name}
                  title={row.author + ' · ' + row.company}
                  extra={
                    <Button type="primary" onClick={() => void load(row)}>
                      查看并复核
                    </Button>
                  }
                >
                  方案号 {row.name}　送审时间 {row.submitted}
                </ProCard>
              ))
            ) : (
              <Empty description="暂无待我复核的方案" />
            ))
          )}
        </Flex>
      </Drawer>
    </>
  );
}
