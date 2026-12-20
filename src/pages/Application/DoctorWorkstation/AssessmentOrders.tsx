import {
  CheckOutlined,
  DeleteOutlined,
  FileAddOutlined,
  PlusOutlined,
  StarFilled,
  StarOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Drawer,
  Empty,
  Form,
  Input,
  Modal,
  Popconfirm,
  Segmented,
  Select,
  Space,
  Spin,
  Tag,
} from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get } from '../ChargeCatalog/service';
import ui from '../Evaluation.module.css';
import { PatientIdentity } from '../PatientIntake/PatientIdentity';
import IntakeRisk from './IntakeRisk';
import * as A from './initial';
import { type Stage, stages } from './pathway';
import * as S from './service';

const roles: Record<string, string> = {
  'Rehab Physician': '康复医师',
  'Rehab Therapist': '康复治疗师',
  'Rehab Nurse': '康复护士',
};
type Person = { user?: string; role?: string };
type Row = Person & { pkg?: A.ScaleSet; scale: A.Scale; reuse?: boolean };
type Mode = 'queue' | 'save' | 'review';
// Quick name filters only. These never determine clinical suitability or scoring.
const domains: Record<string, RegExp> = {
  运动功能: /运动|步行|肌力|关节|Fugl|\b(FMA|FAC|MMT)\b/i,
  平衡能力: /平衡|跌倒|Berg|\b(BBS|TUG)\b/i,
  日常生活: /日常|生活能力|自理|Barthel|\b(ADL|MBI)\b/i,
  疼痛评定: /痛|\b(VAS|NRS)\b/i,
  认知言语: /认知|语言|言语|失语|MoCA|MMSE/i,
};
type Props = {
  onOpen?: (row: Pick<S.OrderRow, 'name' | 'doctype'>) => void;
  context: S.Context;
  stage?: Stage;
  pending: S.OrderItem[];
  siteNow?: string;
  disabled: boolean;
  onDirty: (v: boolean) => void;
  onClose: () => void;
  single: () => void;
  add: (items: S.OrderItem[], mode: Mode) => void;
};

function usePeople(key: string, kind: string, enabled = true) {
  const [search, setSearch] = useState('');
  const [options, set] = useState<S.Choice[]>([]);
  const [error, fail] = useState('');
  const [loading, load] = useState(false);
  const [tick, retry] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    load(true);
    fail('');
    const timer = setTimeout(
      () =>
        S.references(key, kind, search)
          .then((rows) => {
            if (live)
              set((prev) => [
                ...rows,
                ...prev.filter((x) => !rows.some((r) => r.value === x.value)),
              ]);
          })
          .catch((e) => {
            if (live) fail(errorMessage(e));
          })
          .finally(() => {
            if (live) load(false);
          }),
      220,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, kind, search, enabled, tick]);
  return {
    options,
    error,
    retry: () => retry((n) => n + 1),
    props: {
      options,
      loading,
      showSearch: { onSearch: setSearch, optionFilterProp: 'label' },
      placeholder: '搜索姓名或账号',
      style: { minWidth: 136, maxWidth: 240 },
    },
  };
}

export default function AssessmentOrders({
  context,
  stage: initial,
  pending,
  siteNow,
  onOpen,
  disabled,
  onDirty,
  onClose,
  single,
  add,
}: Props) {
  const { message } = App.useApp();
  const visit = context.visit.row;
  const key = context.context.key;
  const [stage, setStage] = useState<Stage>(initial || 'Initial');
  const [catalog, setCatalog] = useState<A.Catalog>();
  const [domain, setDomain] = useState<string>();
  const [filter, setFilter] = useState('全部量表');
  const [search, setSearch] = useState('');
  const [limit, more] = useState(40);
  const [revision, reload] = useState(0);
  const [error, fail] = useState('');
  const [saving, setSaving] = useState(false);
  const [selected, setRows] = useState<Row[]>([]);
  const [rules, setRules] = useState<Record<string, S.ReviewRequirement>>({});
  const [ruleErrors, setErrors] = useState<Record<string, string>>({});
  const requests = useRef(new Set<string>());
  const [reviewer, setReviewer] = useState<string>();
  const [route, setRoute] = useState<'person' | 'self' | 'dept'>('person');
  const [department, setDepartment] = useState<string>();
  const [choose, setChoose] = useState<A.ScaleSet>();
  const [chosen, setChosen] = useState<string[]>([]);
  const [batch, setBatch] = useState<Person>({});
  const [due, setDue] = useState(siteNow?.slice(0, 10) || visit.date);
  const [notes, setNotes] = useState('');
  const [title, setTitle] = useState<string>();
  const sameDay = stage === 'Initial' && visit.kind === 'outpatient';
  const date = sameDay ? visit.date : due;
  const expired = sameDay && siteNow && date < siteNow.slice(0, 10);
  const needReview = selected.some((r) => rules[r.scale.value]?.required);
  const people = usePeople(key, 'assessor');
  const reviewers = usePeople(key, 'assessment_reviewer', needReview);
  const dirty = () => onDirty(true);
  const max = 30 - pending.length;
  useEffect(() => {
    let current = true;
    fail('');
    A.catalog(key)
      .then((r) => {
        if (current) setCatalog(r);
      })
      .catch((e) => {
        if (current) fail(errorMessage(e));
      });
    return () => {
      current = false;
    };
  }, [key, revision]);
  const check = (template: string) => {
    if (rules[template] || requests.current.has(template)) return;
    requests.current.add(template);
    setErrors((old) => ({ ...old, [template]: '' }));
    get<S.ReviewRequirement>('initial_assessment', 'check_scale', {
      key,
      template,
    })
      .then((r) => {
        if (typeof r?.required !== 'boolean') throw Error('复核规则不可用');
        setRules((prev) => ({ ...prev, [template]: r }));
      })
      .catch((e) =>
        setErrors((prev) => ({ ...prev, [template]: errorMessage(e) })),
      )
      .finally(() => requests.current.delete(template));
  };
  const scales = useMemo(
    () => new Map(catalog?.scales.map((r) => [r.value, r])),
    [catalog],
  );
  const filtered =
    (filter === '最近使用'
      ? catalog?.recent
          .map((id) => scales.get(id))
          .filter((v): v is A.Scale => !!v)
      : catalog?.scales
    )?.filter(
      (s) =>
        (!domain || domains[domain]?.test([s.label, s.value].join(' '))) &&
        (filter !== '我的常用' || catalog?.favorites.includes(s.value)) &&
        [s.value, s.label].some((v) =>
          v.toLowerCase().includes(search.trim().toLowerCase()),
        ),
    ) || [];
  const duplicate = (id: string, at = stage) =>
    pending.some(
      (r) => r.kind === 'Assessment' && r.template === id && r.stage === at,
    );
  const assignPerson = (row: Row, choice: Person) => {
    const preference = row.pkg?.items.find(
      (item) => item.template === row.scale.value,
    )?.role;
    const available = people.options.find(
      (p) => p.value === choice.user,
    )?.roles;
    return {
      ...row,
      ...choice,
      role:
        choice.role ||
        (preference && available?.includes(preference)
          ? preference
          : undefined),
    };
  };
  const pick = (ids: string[], pkg?: A.ScaleSet) => {
    if (pkg && selected.some((r) => ids.includes(r.scale.value))) {
      message.warning('套餐包含已选量表，请先移除重复项或取消勾选可选项');
      return;
    }
    const fresh = ids.filter(
      (id) => !selected.some((r) => r.scale.value === id),
    );
    if (!fresh.length) {
      message.info('所选量表已在本次清单中');
      return;
    }
    if (fresh.some((id) => duplicate(id) || !scales.has(id))) {
      message.warning('包含待开清单已有或不可用的量表，请逐项核对');
      return;
    }
    if (fresh.length + selected.length > max) {
      message.warning('每份待开清单最多 30 项');
      return;
    }
    fresh.forEach(check);
    setRows([
      ...selected,
      ...fresh.map((id) =>
        assignPerson({ scale: scales.get(id) as A.Scale, pkg }, batch),
      ),
    ]);
    setChoose(undefined);
    dirty();
  };
  const remove = (id: string) => {
    const pkg = selected.find((r) => r.scale.value === id)?.pkg;
    if (pkg?.items.some((i) => i.template === id && i.required)) {
      setRows(selected.filter((r) => r.pkg?.id !== pkg.id));
      message.info('已移除整套量表，可重新选用套餐');
      dirty();
      return;
    }
    setRows(selected.filter((r) => r.scale.value !== id));
    dirty();
  };
  const pref = async (values: object) => {
    if (!catalog || saving) return;
    setSaving(true);
    try {
      const prefs = await A.preference({
        key,
        version: catalog.version,
        ...values,
      });
      setCatalog({ ...catalog, ...prefs });
      setTitle(undefined);
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };
  const person = (
    value: Person,
    change: (v: Person) => void,
    label: string,
  ) => {
    const options = (
      people.options.find((p) => p.value === value.user)?.roles || []
    )
      .filter((r) => roles[r])
      .map((value) => ({ value, label: roles[value] }));
    return (
      <Space wrap size={4}>
        <Select
          {...people.props}
          aria-label={label}
          value={value.user}
          onChange={(user: string) => {
            const available =
              people.options
                .find((r) => r.value === user)
                ?.roles?.filter((r) => roles[r]) || [];
            change({
              user,
              role: available.length === 1 ? available[0] : undefined,
            });
            dirty();
          }}
        />
        {options.length > 1 && (
          <Select
            aria-label={label + '岗位'}
            placeholder="执行岗位"
            style={{ minWidth: 110 }}
            options={options}
            value={value.role}
            onChange={(role) => {
              change({ user: value.user, role });
              dirty();
            }}
          />
        )}
      </Space>
    );
  };
  const ready =
    selected.length > 0 &&
    !!notes.trim() &&
    !!date &&
    !expired &&
    (route === 'dept'
      ? !!department
      : route === 'self'
        ? !!catalog?.user
        : true) &&
    selected.every(
      (r) =>
        (route !== 'person' || (r.user && r.role)) &&
        rules[r.scale.value] &&
        !duplicate(r.scale.value) &&
        (!r.pkg || r.pkg.stages.includes(stage)),
    ) &&
    (!needReview || !!reviewer);
  const finish = (mode: Mode) => {
    if (!ready || disabled || saving) return;
    add(
      selected.map(({ scale, user, role, reuse, pkg }) => ({
        kind: 'Assessment',
        template: scale.value,
        stage,
        ...(pkg ? { package_id: pkg.id, package_version: pkg.version } : {}),
        ...(route === 'dept'
          ? { route_department: department }
          : route === 'self'
            ? { assignee: catalog?.user, role: 'Rehab Physician' }
            : { role, assignee: user }),
        notes: notes.trim(),
        due_date: date,
        reuse_assessment: route !== 'dept' && !!reuse,
        clinical_reviewer: rules[scale.value]?.required ? reviewer : undefined,
      })),
      mode,
    );
  };
  return (
    <Drawer
      open
      size="min(1490px,100vw)"
      styles={{
        body: { padding: 0, display: 'flex', flexDirection: 'column' },
      }}
      title={
        <Space>
          <FileAddOutlined />
          新开评估医嘱
        </Space>
      }
      onClose={onClose}
      extra={
        <Button disabled={disabled || saving} onClick={single}>
          单项开立
        </Button>
      }
    >
      <div className={ui.screen}>
        <PatientIdentity
          extra={onOpen && <IntakeRisk context={context} onOpen={onOpen} />}
          name={visit.patient_name}
          patient={visit.patient}
          visit={visit.name}
          kind={visit.kind}
        >
          <span>
            {visit.department}　{visit.practitioner_name}　{visit.date}
          </span>
        </PatientIdentity>
        <div className={ui.row} style={{ padding: '14px 20px 0' }}>
          <Space wrap>
            <b>评估阶段</b>
            <Segmented<Stage>
              options={Object.entries(stages).map(([value, label]) => ({
                value: value as Stage,
                label,
              }))}
              value={stage}
              onChange={(v) => {
                setStage(v);
                setRows(selected.map((r) => ({ ...r, reuse: false })));
                dirty();
              }}
            />
          </Space>
          <small>
            {sameDay
              ? '门诊初评须在接诊当天完成'
              : visit.kind === 'outpatient'
                ? '跨日复评须关联本次就诊的有效疗程'
                : '请在本次住院期间完成评估'}
          </small>
        </div>
        {expired && (
          <Alert
            type="warning"
            showIcon
            title="本次门诊初评日期已过，请核对就诊记录。"
          />
        )}
        {error && (
          <Alert
            type="error"
            title={error}
            action={
              <Button onClick={() => reload((v) => v + 1)}>重新载入</Button>
            }
          />
        )}
        <div className={ui.two}>
          <section className={ui.main}>
            <div className={ui.head}>
              <div className={ui.row}>
                <h3>选择量表</h3>
                <Input.Search
                  allowClear
                  placeholder="搜索量表名称或编码"
                  style={{ width: 240, maxWidth: '100%' }}
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    more(40);
                  }}
                />
              </div>
              <Space wrap style={{ marginTop: 12 }}>
                {filter !== '评估套餐' && (
                  <Select
                    aria-label="按功能筛选量表名称"
                    placeholder="按功能筛选名称"
                    allowClear
                    value={domain}
                    onChange={(v) => {
                      setDomain(v);
                      more(40);
                    }}
                    style={{ minWidth: 160 }}
                    options={Object.keys(domains).map((v) => ({
                      label: v,
                      value: v,
                    }))}
                  />
                )}
                {['全部量表', '我的常用', '最近使用', '评估套餐'].map((v) => (
                  <Button
                    key={v}
                    type={v === filter ? 'primary' : 'text'}
                    onClick={() => {
                      setFilter(v);
                      setDomain(undefined);
                      more(40);
                    }}
                  >
                    {v}
                  </Button>
                ))}
              </Space>
            </div>
            <div className={ui.questions}>
              {!catalog && !error && <Spin />}
              {catalog && !catalog.scales.length ? (
                <Empty
                  description={
                    <Space orientation="vertical" size={6}>
                      <strong>当前没有可选量表</strong>
                      <span>
                        请联系管理员在「基础数据 →
                        量表题库管理」新增量表，提交审核并发布。
                      </span>
                      <small>
                        已有量表时，请核对当前账号的量表读取权限。配置完成后可在此重新加载。
                      </small>
                    </Space>
                  }
                >
                  <Button
                    onClick={() => {
                      setCatalog(undefined);
                      reload((n) => n + 1);
                    }}
                  >
                    重新加载量表
                  </Button>
                </Empty>
              ) : filter === '评估套餐' ? (
                <>
                  {catalog?.packages
                    ?.filter(
                      (p) =>
                        p.stages.includes(stage) &&
                        [p.title, p.indication, p.department].some((v) =>
                          v?.includes(search.trim()),
                        ),
                    )
                    .map((p) => (
                      <div key={p.id} className={ui.entry}>
                        <div>
                          <b>{p.title}</b>{' '}
                          <Tag color="cyan">
                            {p.department || '机构共享'} · V{p.version}
                          </Tag>
                          <small>
                            {p.indication}　
                            {p.items
                              .map((i) => scales.get(i.template)?.label)
                              .join('、')}
                          </small>
                        </div>
                        <Button
                          onClick={() => {
                            setChoose(p);
                            setChosen(p.items.map((i) => i.template));
                          }}
                        >
                          选用套餐
                        </Button>
                      </div>
                    ))}
                  {!catalog?.bundles.length &&
                    !catalog?.packages?.some((p) =>
                      p.stages.includes(stage),
                    ) && <Empty description="选中量表后可以保存为个人套餐" />}
                  {catalog?.bundles
                    .filter((b) => b.title.includes(search.trim()))
                    .map((b) => (
                      <div key={b.id} className={ui.entry}>
                        <div>
                          <b>{b.title}</b>
                          <small>
                            {b.projects
                              .map((id) => scales.get(id)?.label)
                              .join('、')}
                          </small>
                        </div>
                        <Button
                          disabled={b.unavailable}
                          onClick={() => pick(b.projects)}
                        >
                          {b.unavailable ? '部分量表不可用' : '加入套餐'}
                        </Button>
                        <Popconfirm
                          title="删除此个人套餐？"
                          onConfirm={() => pref({ action: 'remove', id: b.id })}
                        >
                          <Button
                            type="text"
                            aria-label="删除套餐"
                            icon={<DeleteOutlined />}
                          />
                        </Popconfirm>
                      </div>
                    ))}
                </>
              ) : (
                <>
                  {catalog && !filtered.length && (
                    <Empty
                      description={
                        search || domain
                          ? '暂无匹配的量表'
                          : filter === '我的常用'
                            ? '点击量表旁的星标即可收藏'
                            : '暂无最近使用的量表'
                      }
                    >
                      <Button
                        onClick={() => {
                          setSearch('');
                          setDomain(undefined);
                          setFilter('全部量表');
                          more(40);
                        }}
                      >
                        查看全部量表
                      </Button>
                    </Empty>
                  )}
                  {filtered.slice(0, limit).map((s) => {
                    const chosen = selected.some(
                        (r) => r.scale.value === s.value,
                      ),
                      fav = catalog?.favorites.includes(s.value);
                    return (
                      <div
                        className={ui.entry}
                        data-picked={chosen}
                        key={s.value}
                      >
                        <button
                          type="button"
                          className={ui.scale}
                          aria-pressed={chosen}
                          onClick={() =>
                            chosen ? remove(s.value) : pick([s.value])
                          }
                        >
                          <b>{s.label}</b>
                          <small>
                            {s.count} 项{' '}
                            {s.label === s.value ? '' : ' · ' + s.value}
                          </small>
                        </button>
                        <Button
                          type="text"
                          disabled={saving}
                          aria-label={(fav ? '取消收藏' : '收藏') + s.label}
                          onClick={() =>
                            pref({
                              action: fav ? 'unfavorite' : 'favorite',
                              project: s.value,
                            })
                          }
                          icon={
                            fav ? (
                              <StarFilled style={{ color: '#d99420' }} />
                            ) : (
                              <StarOutlined />
                            )
                          }
                        />
                        <Button
                          type={chosen ? 'primary' : 'default'}
                          aria-label={(chosen ? '取消选择' : '选择') + s.label}
                          icon={chosen ? <CheckOutlined /> : <PlusOutlined />}
                          onClick={() =>
                            chosen ? remove(s.value) : pick([s.value])
                          }
                        />
                      </div>
                    );
                  })}
                  {limit < filtered.length && (
                    <Button block onClick={() => more(limit + 40)}>
                      显示更多（共 {filtered.length} 项）
                    </Button>
                  )}
                </>
              )}
            </div>
          </section>
          <aside className={ui.pane}>
            <ProCard
              title={'已选评估 · ' + selected.length}
              extra={
                <Button
                  type="link"
                  disabled={!selected.length || saving}
                  onClick={() => setTitle('')}
                >
                  保存为套餐
                </Button>
              }
              headerBordered
            >
              <Segmented
                block
                value={route}
                options={[
                  { label: '指定执行人', value: 'person' },
                  { label: '本人评估', value: 'self' },
                  { label: '科室分派', value: 'dept' },
                ]}
                onChange={(v) => {
                  setRoute(v as typeof route);
                  dirty();
                }}
              />
              {route === 'self' && (
                <p className={ui.note}>
                  下达后请在「评估医嘱 →
                  本人评估」填写并提交。执行资格由系统核验。
                </p>
              )}
              {route === 'dept' && (
                <Form.Item label="接收科室" required style={{ marginTop: 12 }}>
                  <Select
                    aria-label="接收科室"
                    value={department}
                    placeholder="选择本科室或院内其他科室"
                    options={catalog?.departments?.map((value) => ({
                      value,
                      label: value,
                    }))}
                    onChange={(v) => {
                      setDepartment(v);
                      dirty();
                    }}
                    notFoundContent="暂无已配置有效负责人的科室"
                  />
                  <small>
                    医嘱生效后，由接收科室负责人在「治疗分派 →
                    评估分派」指定治疗师。
                  </small>
                </Form.Item>
              )}
              {route === 'person' && (
                <div className={ui.row} style={{ marginTop: 12 }}>
                  <b>批量指定执行人</b>
                  {person(
                    batch,
                    (v) => {
                      setBatch(v);
                      setRows(selected.map((r) => assignPerson(r, v)));
                    },
                    '批量指定执行人',
                  )}
                </div>
              )}
              {route === 'person' && people.error && (
                <Alert
                  title={people.error}
                  action={<Button onClick={people.retry}>重试</Button>}
                />
              )}
              {!selected.length && (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="从量表库选择一项或多项"
                />
              )}
              {selected.map((r, i) => {
                const id = r.scale.value,
                  rule = rules[id];
                const previous = context.assessment_history?.find(
                  (h) =>
                    h.assessment_template === id &&
                    h.stage === stage &&
                    (visit.kind === 'outpatient'
                      ? h.patient_encounter
                      : h.inpatient_record) === visit.name,
                );
                return (
                  <div key={id} className={ui.line}>
                    <div className={ui.row}>
                      <b>{r.scale.label}</b>
                      <Space wrap>
                        {route === 'person' &&
                          person(
                            r,
                            (v) =>
                              setRows(
                                selected.map((row, j) =>
                                  i === j ? assignPerson(row, v) : row,
                                ),
                              ),
                            r.scale.label + '执行人',
                          )}
                        <Button
                          type="text"
                          title={
                            r.pkg?.items.some(
                              (it) => it.template === id && it.required,
                            )
                              ? '移除整个套餐'
                              : '移除量表'
                          }
                          aria-label={'移除' + r.scale.label}
                          icon={<DeleteOutlined />}
                          onClick={() => remove(id)}
                        />
                      </Space>
                    </div>
                    {r.pkg && (
                      <small>
                        {r.pkg.title} ·{' '}
                        {r.pkg.items.find((it) => it.template === id)?.required
                          ? '必选，移除将取消整套'
                          : '可选'}
                        　
                        {
                          roles[
                            r.pkg.items.find((it) => it.template === id)
                              ?.role || ''
                          ]
                        }
                      </small>
                    )}
                    {r.pkg && !r.pkg.stages.includes(stage) && (
                      <Alert
                        type="warning"
                        title="套餐不适用于此阶段，请切换阶段或移除套餐"
                      />
                    )}
                    {duplicate(id) && (
                      <Alert type="error" title="待开清单中已存在同阶段量表" />
                    )}
                    {previous && (
                      <small>本次就诊已有同阶段评估 · {previous.name}</small>
                    )}
                    {ruleErrors[id] ? (
                      <Alert
                        title={ruleErrors[id]}
                        action={<Button onClick={() => check(id)}>重试</Button>}
                      />
                    ) : rule ? (
                      <small>
                        {rule.required && <Tag color="orange">须复核</Tag>}
                        {rule.reason}
                      </small>
                    ) : (
                      <Spin size="small" />
                    )}
                  </div>
                );
              })}
              <Form layout="vertical" style={{ marginTop: 16 }}>
                <Form.Item label="要求完成日期" required>
                  <Input
                    type="date"
                    value={date}
                    disabled={sameDay}
                    onChange={(e) => {
                      setDue(e.target.value);
                      dirty();
                    }}
                  />
                </Form.Item>
                {needReview && (
                  <Form.Item
                    required
                    label="指定复核医师（仅用于须复核的量表）"
                  >
                    <Select
                      {...reviewers.props}
                      value={reviewer}
                      onChange={(v) => {
                        setReviewer(v);
                        dirty();
                      }}
                    />
                    {reviewers.error && (
                      <Alert
                        title={reviewers.error}
                        action={<Button onClick={reviewers.retry}>重试</Button>}
                      />
                    )}
                  </Form.Item>
                )}
                <Form.Item label="医嘱说明" required>
                  <Input.TextArea
                    placeholder="填写评估目的、重点及注意事项"
                    maxLength={500}
                    showCount
                    rows={3}
                    value={notes}
                    onChange={(e) => {
                      setNotes(e.target.value);
                      dirty();
                    }}
                  />
                </Form.Item>
                {route !== 'dept' && (
                  <Checkbox
                    checked={
                      !!selected.length && selected.every((r) => r.reuse)
                    }
                    disabled={!selected.length}
                    onChange={(e) => {
                      setRows(
                        selected.map((r) => ({
                          ...r,
                          reuse: e.target.checked,
                        })),
                      );
                      dirty();
                    }}
                  >
                    同次就诊、同阶段、同量表存在有效待办时引用已有任务
                  </Checkbox>
                )}
              </Form>
            </ProCard>
          </aside>
        </div>
        <div className={ui.foot}>
          <span>
            {pending.length
              ? '将与待开清单中的 ' + pending.length + ' 项一同保存、核对'
              : '下达前将逐项核验医嘱及重复待办'}
          </span>
          <Space wrap>
            <Button
              onClick={() => {
                setRows([]);
                setBatch({});
              }}
            >
              清空选择
            </Button>
            <Button
              disabled={!ready || disabled}
              onClick={() => finish('queue')}
            >
              加入待开清单
            </Button>
            <Button
              disabled={!ready || disabled}
              onClick={() => finish('save')}
            >
              保存草稿
            </Button>
            <Button
              type="primary"
              disabled={!ready || disabled}
              onClick={() => finish('review')}
            >
              核对并下达（{selected.length + pending.length}）
            </Button>
          </Space>
        </div>
      </div>
      <Modal
        open={!!choose}
        title={choose?.title}
        onCancel={() => setChoose(undefined)}
        okText="加入所选量表"
        cancelText="取消"
        okButtonProps={{ disabled: !chosen.length }}
        onOk={() => pick(chosen, choose)}
      >
        <p>
          {choose?.indication}　{choose?.department || '机构共享'} · V
          {choose?.version}
        </p>
        {choose?.items.map((i) => (
          <div className={ui.line} key={i.template}>
            <Checkbox
              disabled={i.required}
              checked={chosen.includes(i.template)}
              onChange={(e) =>
                setChosen(
                  e.target.checked
                    ? [...chosen, i.template]
                    : chosen.filter((t) => t !== i.template),
                )
              }
            >
              {scales.get(i.template)?.label}
            </Checkbox>
            <Tag>{i.required ? '必选' : '可选'}</Tag> {roles[i.role || '']}
          </div>
        ))}
      </Modal>
      <Modal
        open={title !== undefined}
        title="保存个人评估套餐"
        okText="保存套餐"
        confirmLoading={saving}
        okButtonProps={{ disabled: !title?.trim() }}
        onCancel={() => setTitle(undefined)}
        onOk={() =>
          pref({
            action: 'save',
            title: title?.trim(),
            projects: selected.map((r) => r.scale.value),
          })
        }
      >
        <p>仅保存量表组合，不包含患者、医嘱说明或人员信息。</p>
        <Input
          maxLength={40}
          placeholder="套餐名称，请勿填写患者信息"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </Modal>
    </Drawer>
  );
}
