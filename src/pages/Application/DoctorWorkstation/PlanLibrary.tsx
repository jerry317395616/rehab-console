import {
  BookOutlined,
  SaveOutlined,
  StarFilled,
  StarOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  DatePicker,
  Empty,
  Input,
  Modal,
  Popconfirm,
  Segmented,
  Space,
  Spin,
  Tag,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get, post } from '../ChargeCatalog/service';
import ui from './PlanLibrary.module.css';
import {
  display,
  formatDay,
  type Pattern,
  type Preset,
  plus,
} from './planTiming';
import type { Choice } from './service';

type Catalog = { department?: string; rows: Preset[] };
type Props = {
  visit: string;
  projects: Choice[];
  start: string;
  until?: string;
  earliest?: string;
  collect?: () => Pattern;
  apply?: (preset: Preset, start: string) => void;
  busy: boolean;
  dirty?: boolean;
};
type Tab = '全部' | '常用' | '个人' | '科室' | '待复核';
const scopeName = { personal: '个人', department: '科室' };
const stateName = { active: '可用', pending: '待复核', returned: '已退回' };
const ref = (p: Preset) => ({ id: p.id, version: p.version });
function Preview({ body, projects }: { body: Pattern; projects: Choice[] }) {
  return (
    <div className={ui.preview}>
      <div className={ui.metrics}>
        <span>
          方案周期 <b>{body.span}</b> 天
        </span>
        <span>
          第 <b>{body.review_day}</b> 天复评
        </span>
        <span>
          <b>{body.items.length}</b> 个项目
        </span>
      </div>
      {body.items.map((r, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: Immutable ordered preview, identical rows can be repeated.
        <div className={ui.item} key={i}>
          <strong>
            {projects.find((p) => p.value === r.therapy_type)?.label ||
              r.therapy_type}
          </strong>
          <div>
            {display(r.schedule)} · {r.schedule.planned_duration} 分钟/次 · 共{' '}
            {r.sessions} 次
          </div>
          <small>
            第 {r.first} 至 {r.last} 天
            {r.review_day && ` · 第 ${r.review_day} 天复评`}
          </small>
        </div>
      ))}
    </div>
  );
}

export default function PlanLibrary({
  visit,
  projects,
  start,
  earliest,
  until,
  collect,
  apply,
  busy,
  dirty,
}: Props) {
  const { message, modal } = App.useApp();
  const [mode, setMode] = useState<'browse' | 'save'>();
  const [data, setData] = useState<Catalog>();
  const [search, find] = useState('');
  const [tab, filter] = useState<Tab>('全部');
  const [selection, pick] = useState('');
  const [date, anchor] = useState('');
  const [note, reason] = useState('');
  const [scope, choose] = useState<Preset['scope']>('personal');
  const [title, rename] = useState('');
  const [body, stage] = useState<Pattern>();
  const [edit, revise] = useState<Preset>();
  const [error, fail] = useState('');
  const [version, reload] = useState(0);
  const [posting, lock] = useState(false);
  const pending = useRef(false);
  const request = useRef<{ id: string; payload: string } | undefined>(
    undefined,
  );
  useEffect(() => {
    if (!mode) return;
    let current = true;
    setData(undefined);
    fail('');
    get<Catalog>('plan_presets', 'listing', { key: visit })
      .then((v) => {
        if (current) setData(v);
      })
      .catch((e) => {
        if (current) fail(errorMessage(e));
      });
    return () => {
      current = false;
    };
  }, [visit, mode, version]);
  function begin(save?: boolean, prior?: Preset) {
    if (save && collect) {
      try {
        stage(collect());
      } catch (e) {
        message.warning(e instanceof Error ? e.message : '请完善治疗安排');
        return;
      }
      rename(prior?.title || '');
      choose(prior?.scope || 'personal');
      revise(prior);
    }
    find('');
    filter('全部');
    pick('');
    reason('');
    anchor(start);
    fail('');
    request.current = undefined;
    setMode(save ? 'save' : 'browse');
  }
  const rows = (data?.rows || [])
    .filter((p) => {
      const match =
        tab === '全部' ||
        (tab === '常用' && p.favorite) ||
        (tab === '待复核' && p.reviewable) ||
        scopeName[p.scope] === tab;
      return (
        match && p.title.toLowerCase().includes(search.toLowerCase().trim())
      );
    })
    .sort((a, b) => Number(b.favorite) - Number(a.favorite));
  const selected = rows.find((p) => p.id === selection) || rows[0];
  const end = selected?.body && date ? plus(date, selected.body.span) : '';
  const invalid =
    !end || Boolean((earliest && date < earliest) || (until && end > until));
  async function change(
    action: string,
    params: Record<string, unknown>,
    notice: string,
  ) {
    if (pending.current) return;
    pending.current = true;
    lock(true);
    fail('');
    const values = { action, key: visit, ...params };
    const payload = JSON.stringify(values);
    if (request.current?.payload !== payload)
      request.current = { id: crypto.randomUUID(), payload };
    try {
      const result = await post<{ id: string }>('plan_presets', 'change', {
        ...values,
        request_id: request.current.id,
      });
      if (!result?.id) throw Error();
      request.current = undefined;
      message.success(notice);
      if (action === 'save') setMode(undefined);
      else {
        reason('');
        reload((n) => n + 1);
      }
    } catch (e) {
      fail(errorMessage(e));
    } finally {
      pending.current = false;
      lock(false);
    }
  }
  function applySelected(p: Preset) {
    if (!apply || !p.body || invalid || posting) return;
    const accept = () => {
      apply(p, date);
      setMode(undefined);
    };
    if (dirty)
      modal.confirm({
        title: '替换已填写的项目和方案日期？',
        content:
          '将清空当前项目的目的、资源要求和目标对应关系。保留方案名称、评估依据、总体目标和方案说明。',
        okText: '确认替换',
        cancelText: '继续编辑',
        onOk: accept,
      });
    else accept();
  }
  const saving = mode === 'save';
  return (
    <Space wrap>
      <Button
        disabled={busy}
        icon={<BookOutlined aria-hidden />}
        onClick={() => begin()}
      >
        方案模板库
      </Button>
      {collect && (
        <Button
          disabled={busy}
          icon={<SaveOutlined aria-hidden />}
          onClick={() => begin(true)}
        >
          另存为模板
        </Button>
      )}
      <Modal
        title={
          saving
            ? edit
              ? '用当前安排修订模板'
              : '保存治疗方案模板'
            : '治疗方案模板库'
        }
        open={!!mode}
        width={860}
        centered
        footer={null}
        mask={{ closable: false }}
        keyboard={!posting}
        closable={!posting}
        onCancel={() => setMode(undefined)}
        styles={{ body: { maxHeight: '78dvh', overflowY: 'auto' } }}
      >
        {error && (
          <Alert
            showIcon
            type="error"
            title={error}
            action={
              <Button
                size="small"
                disabled={posting}
                onClick={() => reload((n) => n + 1)}
              >
                刷新模板库
              </Button>
            }
          />
        )}
        {!data && !error && <Spin />}
        {data && saving && body && (
          <>
            <Alert
              type="info"
              showIcon
              title="仅保存项目、周期、频次、时长和复评安排"
              description="请另起通用名称，不要写入患者信息。每次套用后，需为当前患者重新核对治疗目标、临床目的和资源要求。"
            />
            <div className={ui.toolbar}>
              <Input
                aria-label="模板名称"
                value={title}
                disabled={posting}
                placeholder="输入通用模板名称"
                maxLength={60}
                onChange={(e) => rename(e.target.value)}
              />
              <Segmented
                disabled={posting || !!edit}
                value={scope}
                onChange={choose}
                options={[
                  { value: 'personal', label: '个人模板' },
                  {
                    value: 'department',
                    label: '科室模板',
                    disabled: !data.department,
                  },
                ]}
              />
            </div>
            <Preview body={body} projects={projects} />
            <div className={ui.bar}>
              <small>
                {scope === 'department'
                  ? `${data.department} · 另一位有复核授权的本科医师通过后共享`
                  : data.department
                    ? '仅本人在当前机构使用'
                    : '未匹配本次就诊科室的医师档案，仅可保存个人模板'}
              </small>
              <Button
                type="primary"
                disabled={!title.trim()}
                loading={posting}
                onClick={() =>
                  change(
                    'save',
                    {
                      scope,
                      title: title.trim(),
                      body,
                      ref: edit ? ref(edit) : undefined,
                    },
                    scope === 'personal'
                      ? '个人模板已保存'
                      : '已提交科室模板复核',
                  )
                }
              >
                {scope === 'personal' ? '保存个人模板' : '提交科室复核'}
              </Button>
            </div>
          </>
        )}
        {data && !saving && (
          <>
            <div className={ui.toolbar}>
              <Segmented<Tab>
                disabled={posting}
                value={tab}
                onChange={(v) => {
                  filter(v);
                  pick('');
                  reason('');
                }}
                options={['全部', '常用', '个人', '科室', '待复核']}
              />
              <Input
                disabled={posting}
                allowClear
                value={search}
                placeholder="搜索模板名称"
                onChange={(e) => {
                  find(e.target.value);
                  pick('');
                  reason('');
                }}
              />
            </div>
            {selected ? (
              <div className={ui.layout}>
                <div className={ui.list}>
                  {rows.map((p) => (
                    <button
                      disabled={posting}
                      type="button"
                      key={p.id}
                      aria-pressed={p.id === selected.id}
                      onClick={() => {
                        pick(p.id);
                        reason('');
                        fail('');
                      }}
                    >
                      <strong>
                        {p.favorite && <StarFilled className={ui.star} />}{' '}
                        {p.title}
                      </strong>
                      <small>
                        {scopeName[p.scope]} · V{p.version} ·{' '}
                        {stateName[p.status]}
                      </small>
                    </button>
                  ))}
                </div>
                <ProCard
                  variant="outlined"
                  size="small"
                  title={selected.title}
                  extra={
                    <Space>
                      <Tag>
                        {selected.scope === 'department'
                          ? data.department
                          : '个人'}
                      </Tag>
                      {selected.status === 'active' && (
                        <Button
                          size="small"
                          disabled={posting}
                          aria-label={
                            selected.favorite ? '取消常用' : '设为常用'
                          }
                          icon={
                            selected.favorite ? (
                              <StarFilled className={ui.star} />
                            ) : (
                              <StarOutlined />
                            )
                          }
                          onClick={() =>
                            change(
                              'favorite',
                              {
                                ref: ref(selected),
                                favorite: !selected.favorite,
                              },
                              selected.favorite ? '已取消常用' : '已加入常用',
                            )
                          }
                        />
                      )}
                    </Space>
                  }
                >
                  <div className={ui.sub}>
                    创建人 {selected.author} · V{selected.version} ·{' '}
                    {stateName[selected.status]}
                  </div>
                  {selected.note && <p>复核意见　{selected.note}</p>}
                  {selected.blocker ? (
                    <Alert type="warning" title={selected.blocker} />
                  ) : (
                    selected.body && (
                      <Preview body={selected.body} projects={projects} />
                    )
                  )}
                  {selected.reviewable && (
                    <>
                      <Input.TextArea
                        aria-label="模板复核意见"
                        placeholder="请输入复核意见"
                        value={note}
                        maxLength={300}
                        rows={2}
                        onChange={(e) => reason(e.target.value)}
                        disabled={posting}
                      />
                      <div className={ui.bar}>
                        <Button
                          danger
                          disabled={!note.trim() || posting}
                          onClick={() =>
                            change(
                              'return',
                              { ref: ref(selected), note },
                              '已退回作者',
                            )
                          }
                        >
                          退回修改
                        </Button>
                        <Button
                          type="primary"
                          disabled={
                            !note.trim() || posting || !!selected.blocker
                          }
                          onClick={() =>
                            change(
                              'approve',
                              { ref: ref(selected), note },
                              '科室模板已发布',
                            )
                          }
                        >
                          复核并发布
                        </Button>
                      </div>
                    </>
                  )}
                  {selected.own && (
                    <Space wrap>
                      {collect &&
                        (selected.scope === 'personal' ||
                          selected.status === 'returned') && (
                          <Button
                            size="small"
                            disabled={posting}
                            onClick={() => begin(true, selected)}
                          >
                            用当前安排修订
                          </Button>
                        )}
                      <Popconfirm
                        title="停用后将无法再套用，已有治疗方案保留。"
                        okText="确认停用"
                        cancelText="取消"
                        onConfirm={() =>
                          change('retire', { ref: ref(selected) }, '已停用模板')
                        }
                      >
                        <Button
                          size="small"
                          type="text"
                          danger
                          disabled={posting}
                        >
                          停用模板
                        </Button>
                      </Popconfirm>
                    </Space>
                  )}
                  {apply && selected.status === 'active' && selected.body && (
                    <>
                      <div className={ui.bar}>
                        <Space wrap>
                          起始日
                          <DatePicker
                            allowClear={false}
                            value={date ? dayjs(date) : null}
                            onChange={(v) => anchor(formatDay(v))}
                          />
                          至 {end}
                        </Space>
                        <Button
                          type="primary"
                          disabled={posting || invalid}
                          onClick={() => applySelected(selected)}
                        >
                          套用到方案
                        </Button>
                      </div>
                      {invalid && (
                        <Alert
                          type="warning"
                          title="安排超出当前疗程，请调整起始日或选择其他模板。"
                        />
                      )}
                    </>
                  )}
                </ProCard>
              </div>
            ) : (
              <Empty
                description={
                  tab === '待复核'
                    ? '暂无需要你复核的科室模板'
                    : '暂无匹配模板，可在制定方案时将项目安排另存为模板。'
                }
              />
            )}
          </>
        )}
      </Modal>
    </Space>
  );
}
