import {
  AppstoreOutlined,
  BookOutlined,
  CheckCircleOutlined,
  CheckOutlined,
  ClockCircleOutlined,
  DeleteOutlined,
  FileAddOutlined,
  HistoryOutlined,
  InboxOutlined,
  InfoCircleOutlined,
  PlusOutlined,
  ProfileOutlined,
  StarFilled,
  StarOutlined,
  TeamOutlined,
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
import AssessmentHeader from './AssessmentHeader';
import {
  catalogView,
  domains,
  priorScales,
  scaleDomains,
} from './assessmentCatalog';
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
const sources = [
  { title: '全部量表', icon: <AppstoreOutlined aria-hidden="true" /> },
  { title: '我的常用', icon: <StarOutlined aria-hidden="true" /> },
  { title: '最近使用', icon: <ClockCircleOutlined aria-hidden="true" /> },
  { title: '评估套餐', icon: <InboxOutlined aria-hidden="true" /> },
  { title: priorScales, icon: <HistoryOutlined aria-hidden="true" /> },
];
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
  const view = useMemo(
    () => catalogView(catalog, context, stage, filter, search),
    [catalog, context, stage, filter, search],
  );
  const filtered = domain
    ? view.list.filter((s) => scaleDomains(s).includes(domain))
    : view.list;
  const changeFilter = (value: string) => {
    setFilter(value);
    setDomain(undefined);
    more(40);
  };
  const resetSearch = () => {
    setSearch('');
    changeFilter('全部量表');
  };
  const catalogList = useRef<HTMLDivElement>(null);
  const pickedList = useRef<HTMLElement>(null);
  const library = useRef<HTMLElement>(null);
  useEffect(() => {
    catalogList.current?.scrollTo(0, 0);
  }, [filter, domain, stage, search]);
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
  const unassigned =
    route === 'person' ? selected.filter((r) => !r.user || !r.role).length : 0;
  const blocker = () => {
    if (expired) return '门诊初评日期已过，请核对就诊日期';
    if (!selected.length) return '请先选择量表或评估套餐';
    if (selected.some((r) => r.pkg && !r.pkg.stages.includes(stage)))
      return '请处理与评估阶段不符的套餐';
    if (selected.some((r) => duplicate(r.scale.value)))
      return '请移除与待开清单重复的量表';
    if (selected.some((r) => ruleErrors[r.scale.value]))
      return '复核规则加载失败，请在相应量表下重试';
    if (selected.some((r) => !rules[r.scale.value])) return '正在核对复核规则…';
    if (route === 'dept' && !department) return '请选择接收科室';
    if (route === 'self' && !catalog?.user) return '当前账号无法办理本人评估';
    if (unassigned) return '还有 ' + unassigned + ' 项待指定执行人或岗位';
    if (!date) return '请选择要求完成日期';
    if (needReview && !reviewer) return '请选择复核医师';
    if (!notes.trim()) return '请填写医嘱说明';
    return '';
  };
  const missing = blocker();
  const ready = !missing;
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
        <AssessmentHeader
          context={context}
          extra={onOpen && <IntakeRisk context={context} onOpen={onOpen} />}
        />
        <div className={ui.stageBar}>
          <Space wrap>
            <b>评估阶段</b>
            <Segmented<Stage>
              options={Object.entries(stages).map(([value, label]) => ({
                value: value as Stage,
                label,
              }))}
              value={stage}
              onChange={(v) => {
                if (filter === priorScales && v === 'Initial')
                  changeFilter('全部量表');
                setStage(v);
                setRows(selected.map((r) => ({ ...r, reuse: false })));
                dirty();
              }}
            />
          </Space>
          <small>
            <ClockCircleOutlined aria-hidden="true" />{' '}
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
        <div className={ui.two + ' ' + ui.orderLayout}>
          <section className={ui.main} ref={library} aria-label="选择量表">
            <div className={ui.libraryHeader}>
              <h3>
                <BookOutlined aria-hidden="true" /> 选择量表
              </h3>
              <Input.Search
                allowClear
                aria-label="搜索量表或套餐"
                placeholder={
                  filter === '评估套餐'
                    ? '搜索套餐或所含量表'
                    : '搜索量表名称或编码'
                }
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  more(40);
                }}
              />
            </div>
            <div className={ui.library}>
              <nav aria-label="量表筛选" className={ui.rail}>
                <div className={ui.sources}>
                  {sources.map(({ title, icon }) => {
                    if (title === priorScales && stage === 'Initial')
                      return null;
                    const count =
                      title === '评估套餐'
                        ? view.shared.length + view.personal.length
                        : view.groups[title].length;
                    return (
                      <button
                        key={title}
                        type="button"
                        aria-label={title}
                        aria-pressed={filter === title}
                        onClick={() => changeFilter(title)}
                      >
                        {icon}
                        <span>{title}</span>
                        <small>{count}</small>
                      </button>
                    );
                  })}
                </div>
                {filter !== '评估套餐' && (
                  <div className={ui.domainList}>
                    <small>按名称筛选</small>
                    {Object.keys(domains).map((name) => (
                      <button
                        key={name}
                        type="button"
                        aria-label={name}
                        aria-pressed={domain === name}
                        onClick={() => {
                          setDomain(domain === name ? undefined : name);
                          more(40);
                        }}
                      >
                        <span>{name}</span>
                        <small>{view.counts[name]}</small>
                      </button>
                    ))}
                  </div>
                )}
              </nav>
              <div ref={catalogList} className={ui.questions}>
                {filter === priorScales && (
                  <p className={ui.hint}>
                    仅显示本次就诊以往阶段已完成且当前可选的量表。请核对疗程，重新填写评估。
                    {context.history_truncated && '仅显示部分历史记录。'}
                  </p>
                )}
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
                    {view.shared.map((p) => (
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
                    {catalog &&
                      !view.shared.length &&
                      !view.personal.length && (
                        <Empty
                          description={
                            search.trim()
                              ? '暂无匹配的套餐'
                              : '本阶段暂无套餐，可选中量表后保存为个人套餐'
                          }
                        >
                          <Button onClick={resetSearch}>查看全部量表</Button>
                        </Empty>
                      )}
                    {view.personal.map((b) => (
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
                            : filter === priorScales
                              ? '暂无可选的既往评估量表'
                              : filter === '我的常用'
                                ? '点击量表旁的星标即可收藏'
                                : '暂无最近使用的量表'
                        }
                      >
                        <Button onClick={resetSearch}>查看全部量表</Button>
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
                            <span
                              className={ui.scaleIcon}
                              data-tone={scaleDomains(s)[0]}
                            >
                              <ProfileOutlined aria-hidden="true" />
                            </span>
                            <span>
                              <b>{s.label}</b>
                              <small>
                                {[
                                  s.label === s.value ? '' : s.value,
                                  scaleDomains(s)[0],
                                  s.count + ' 项',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </small>
                              {view.earlier.has(s.value) && (
                                <small>{view.earlier.get(s.value)}已完成</small>
                              )}
                            </span>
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
                            aria-label={
                              (chosen ? '取消选择' : '选择') + s.label
                            }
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
            </div>
          </section>
          <aside ref={pickedList} className={ui.pane} aria-label="已选评估">
            <ProCard
              title={
                <span className={ui.panelHeading}>
                  <ProfileOutlined aria-hidden="true" /> 已选评估{' '}
                  <span className={ui.count}>{selected.length}</span>
                </span>
              }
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
                <div className={ui.batch}>
                  <b>
                    <TeamOutlined aria-hidden="true" /> 批量指定执行人
                  </b>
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
                      <div>
                        <b>{r.scale.label}</b>
                        <small>
                          {r.scale.count} 项
                          {r.scale.value === r.scale.label
                            ? ''
                            : ' · ' + r.scale.value}
                        </small>
                      </div>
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
        <div className={ui.foot + ' ' + ui.orderFoot}>
          <div className={ui.footSummary}>
            <span role="status" data-ready={ready}>
              {ready ? (
                <CheckCircleOutlined aria-hidden="true" />
              ) : (
                <InfoCircleOutlined aria-hidden="true" />
              )}{' '}
              {missing || '下达前将逐项核验医嘱及重复待办'}
            </span>
            {!!pending.length && (
              <small>将与待开清单中的 {pending.length} 项一同保存、核对</small>
            )}
          </div>
          <div className={ui.shortcuts}>
            <Button
              size="small"
              onClick={() =>
                library.current?.scrollIntoView({ block: 'start' })
              }
            >
              返回量表库
            </Button>
            <Button
              size="small"
              onClick={() =>
                pickedList.current?.scrollIntoView({ block: 'start' })
              }
            >
              已选 {selected.length} 项
            </Button>
          </div>
          <Space wrap>
            <Button
              disabled={!selected.length || disabled || saving}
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
