import {
  ApartmentOutlined,
  ArrowLeftOutlined,
  ArrowRightOutlined,
  CalendarOutlined,
  CopyOutlined,
  TeamOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import {
  DrawerForm,
  ProCard,
  ProDescriptions,
  ProFormDateRangePicker,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Form,
  Popconfirm,
  Space,
  Tag,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import calendar from '../DateRange.module.css';
import { medicalOptions } from '../DepartmentList/medicalService';
import { OpsDetailTable, OpsSection, revealOpsField } from '../OpsWorkspace';
import DetailDrawer from '../RosterSlots/DetailDrawer';
import PlanHistory from './PlanHistory';
import PlanPanels from './PlanPanels';
import wizard from './PlanWizard.module.css';
import styles from './RosterEditor.module.css';
import { PersonEditor, SlotEditor, TeamImport } from './RuleEditors';
import {
  api,
  errorMessage,
  kinds,
  mutate,
  type Options,
  type Person,
  type Plan,
  type Slot,
} from './service';
import WeeklySchedule, { availableKind } from './WeeklySchedule';
import WizardPeriod from './WizardPeriod';

export type PlanTab = 'basic' | 'people' | 'slots' | 'generated' | 'history';

export default function PlanEditor({
  name,
  copy,
  readOnly,
  options,
  onClose,
  onSaved,
  initialTab = 'basic',
  onGenerate,
}: {
  name?: string;
  copy?: boolean;
  readOnly?: boolean;
  options: Options;
  onClose: () => void;
  onSaved: () => void;
  initialTab?: PlanTab;
  onGenerate?: (name: string) => void;
}) {
  const [tab, setTab] = useState<string>(name && !copy ? initialTab : 'basic');
  const [form] = Form.useForm();
  const [openPreview, preferPreview] = useState(true);
  const company = Form.useWatch('company', { form, preserve: true }),
    department = Form.useWatch('department', { form, preserve: true });
  const [plan, setPlan] = useState<Plan>();
  const [projectOptions, setProjectOptions] = useState<
    { value: string; label: string }[]
  >([]);
  const [people, setPeople] = useState<Person[]>([]),
    [slots, setSlots] = useState<Slot[]>([]);
  const [personEditor, setPersonEditor] = useState<{ index?: number }>(),
    [slotEditor, setSlotEditor] = useState<{ index?: number; day?: number }>();
  const [teamImport, setTeamImport] = useState(false);
  const [slotDetail, setSlotDetail] = useState<string>();
  const [loading, setLoading] = useState(Boolean(name)),
    [saving, setSaving] = useState(false),
    [error, setError] = useState<string>();
  const dirty = useRef(false),
    busy = useRef(false);
  const { message, modal } = App.useApp();
  const existing = Boolean(name && !copy);
  const create = !existing && !readOnly;
  const editable =
    !readOnly &&
    (!name || Boolean(plan)) &&
    !plan?.hidden_links &&
    (existing ? plan?.can_write : options.can_create);
  const needsEvidence = slots.some((slot) => availableKind(slot.kind));
  const title = Form.useWatch('plan_title', { form, preserve: true });
  const dates = Form.useWatch('dates', { form, preserve: true });
  useEffect(() => {
    let active = true;
    if (name)
      api<Plan>('get_plan', { name })
        .then((value) => {
          if (!active) return;
          setPlan(value);
          setPeople(value.people);
          setSlots(value.slots);
          setProjectOptions(value.project_choices);
          form.setFieldsValue({
            plan_title: `${value.plan_title}${copy ? '（副本）' : ''}`,
            company: value.company,
            department: value.department,
            dates: copy
              ? [
                  dayjs(options.site_today).format('YYYY-MM-DD'),
                  dayjs(options.site_today).add(30, 'day').format('YYYY-MM-DD'),
                ]
              : [value.starts_on, value.ends_on],
          });
        })
        .catch((reason) => active && setError(errorMessage(reason)))
        .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [name, copy, form, options.site_today]);
  function close() {
    if (busy.current) return;
    if (dirty.current && editable)
      modal.confirm({
        title: '放弃尚未保存的排班计划？',
        okText: '放弃',
        cancelText: '继续编辑',
        onOk: onClose,
      });
    else onClose();
  }
  const mark = () => {
    dirty.current = true;
    setError(undefined);
  };
  function checkPeople() {
    if (!people.length) {
      setTab('people');
      setError('请至少添加一名适用人员。');
      return false;
    }
    const missing = needsEvidence
      ? people.findIndex((p) => !p.evidence?.trim())
      : -1;
    if (missing >= 0) {
      setTab('people');
      setError(
        `请为${people[missing].person || people[missing].therapist}填写资质核验依据。`,
      );
      setPersonEditor({ index: missing });
      return false;
    }
    return true;
  }
  async function advance() {
    if (!editable || saving) return;
    if (tab === 'basic') {
      try {
        await form.validateFields([
          'plan_title',
          'company',
          'department',
          'dates',
        ]);
      } catch (failure) {
        const first = (failure as { errorFields?: { name: string[] }[] })
          .errorFields?.[0]?.name;
        if (first) form.scrollToField(first, { block: 'center', focus: true });
        return;
      }
      setTab('people');
    } else if (tab === 'people' && checkPeople()) setTab('slots');
    else return;
    setError(undefined);
  }
  const identityFields = (
    <>
      <ProFormText
        name="plan_title"
        label="计划名称"
        placeholder="例如：康复治疗一组常规周班"
        fieldProps={{ 'aria-label': '计划名称', maxLength: 140 }}
        disabled={!editable}
        rules={[
          { required: true, whitespace: true, message: '请输入计划名称' },
          { max: 140 },
        ]}
      />
      <ProFormSelect
        name="company"
        label="机构"
        placeholder="选择排班所属机构"
        options={options.companies}
        disabled={existing || !editable}
        fieldProps={{
          'aria-label': '机构',
          showSearch: true,
          optionFilterProp: 'label',
        }}
        rules={[{ required: true, message: '请选择机构' }]}
      />
      <ProFormSelect
        name="department"
        label="医疗科室"
        placeholder={company ? '选择执行排班的科室' : '先选择机构'}
        params={{
          company,
          current: plan?.company === company ? plan?.department : undefined,
        }}
        request={({ keyWords, current }) =>
          company
            ? medicalOptions(company, keyWords || '', current || '')
            : Promise.resolve([])
        }
        disabled={existing || !editable || !company}
        fieldProps={{ 'aria-label': '医疗科室', showSearch: true }}
        rules={[{ required: true, message: '请选择医疗科室' }]}
      />
    </>
  );
  const reasonField = (
    <ProFormTextArea
      className={styles.reason}
      name="reason"
      label={create ? '创建说明' : '本次变更说明'}
      placeholder={create ? '简述本计划的用途或排班依据' : undefined}
      rules={[
        {
          required: true,
          whitespace: true,
          message: create ? '请填写创建说明' : '请填写本次变更说明',
        },
        { max: 1000 },
      ]}
      fieldProps={{
        autoSize: { minRows: 2, maxRows: 4 },
        maxLength: 1000,
        showCount: true,
      }}
    />
  );
  return (
    <DrawerForm
      scrollToFirstError={{ block: 'center', focus: true }}
      onFinishFailed={(failure) =>
        revealOpsField(form, failure, (field) => {
          if (field !== 'reason') setTab('basic');
        })
      }
      name="roster-plan-editor"
      title={
        create ? (
          <span className={wizard.title}>
            {copy ? <CopyOutlined /> : <CalendarOutlined />}
            {copy ? '复制排班计划' : '新增排班计划'}
          </span>
        ) : readOnly ? (
          '排班计划详情'
        ) : (
          '编辑排班计划'
        )
      }
      open
      form={form}
      initialValues={{
        company:
          create && !copy && options.companies.length === 1
            ? options.companies[0].value
            : undefined,
        dates: [
          dayjs(options.site_today).format('YYYY-MM-DD'),
          dayjs(options.site_today).add(30, 'day').format('YYYY-MM-DD'),
        ],
      }}
      loading={loading || saving}
      width={create ? 'min(840px, 100vw)' : 'min(1050px, 100vw)'}
      drawerProps={{
        rootClassName: create ? wizard.drawer : undefined,
        destroyOnHidden: true,
        closable: !saving,
        keyboard: !saving,
        mask: { closable: !saving },
      }}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      onValuesChange={(changed) => {
        mark();
        const newCompany = Object.hasOwn(changed, 'company');
        if (existing || (!newCompany && !Object.hasOwn(changed, 'department')))
          return;
        const nextCompany = newCompany ? changed.company : company;
        const nextDepartment = newCompany ? undefined : changed.department;
        const apply = () => {
          form.setFieldsValue({
            company: nextCompany,
            department: nextDepartment,
          });
          setPeople([]);
          setSlots([]);
          setProjectOptions([]);
        };
        if (people.length || slots.length) {
          form.setFieldsValue({ company, department });
          modal.confirm({
            title: '更改计划归属并重新配置排班？',
            content: `当前已选择 ${people.length} 人、${slots.length} 个时段。更改归属将清空这两项配置。`,
            okText: '更改归属',
            cancelText: '保留原配置',
            onOk: apply,
          });
        } else apply();
      }}
      submitter={
        create && editable
          ? {
              render: () => (
                <div className={wizard.footer}>
                  <Button disabled={saving} onClick={close}>
                    取消
                  </Button>
                  <Space wrap>
                    {tab !== 'basic' && (
                      <Button
                        disabled={saving}
                        aria-label="上一步"
                        icon={<ArrowLeftOutlined />}
                        onClick={() => {
                          setError(undefined);
                          setTab(tab === 'slots' ? 'people' : 'basic');
                        }}
                      >
                        上一步
                      </Button>
                    )}
                    {tab === 'slots' && onGenerate && options.can_generate && (
                      <Checkbox
                        checked={openPreview}
                        onChange={(e) => preferPreview(e.target.checked)}
                      >
                        保存后预览排班
                      </Checkbox>
                    )}
                    {tab === 'slots' ? (
                      <Button
                        type="primary"
                        loading={saving}
                        onClick={() => form.submit()}
                      >
                        保存计划
                      </Button>
                    ) : (
                      <Button
                        type="primary"
                        onClick={advance}
                        aria-label="下一步"
                        icon={<ArrowRightOutlined />}
                        iconPlacement="end"
                      >
                        下一步
                      </Button>
                    )}
                  </Space>
                </div>
              ),
            }
          : editable
            ? {
                searchConfig: { submitText: '保存计划', resetText: '取消' },
                render: (_, buttons) => [
                  <Button key="cancel" disabled={saving} onClick={close}>
                    取消
                  </Button>,
                  onGenerate && options.can_generate && !!plan?.enabled && (
                    <Checkbox
                      key="preview"
                      checked={openPreview}
                      onChange={(e) => preferPreview(e.target.checked)}
                    >
                      保存后预览排班
                    </Checkbox>
                  ),
                  buttons[1],
                ],
              }
            : {
                render: () => (
                  <Space wrap>
                    <Button onClick={close}>关闭</Button>
                    {existing &&
                    plan?.can_generate &&
                    plan.enabled &&
                    !plan.hidden_links &&
                    onGenerate ? (
                      <Button
                        type="primary"
                        onClick={() => onGenerate(plan.name)}
                      >
                        生成排班
                      </Button>
                    ) : null}
                  </Space>
                ),
              }
      }
      onFinish={async (values) => {
        if (!editable || busy.current) return false;
        if (create && tab !== 'slots') {
          await advance();
          return false;
        }
        if (!checkPeople()) return false;
        if (!slots.length) {
          setTab('slots');
          setError('请至少添加一个每周班次。');
          return false;
        }
        busy.current = true;
        setSaving(true);
        setError(undefined);
        try {
          const result = await mutate('save_plan', {
            name: existing ? name : undefined,
            modified: existing ? plan?.modified : undefined,
            plan_title: values.plan_title,
            company: values.company,
            department: values.department,
            starts_on: values.dates[0],
            ends_on: values.dates[1],
            reason: values.reason,
            people: people.map(({ therapist, evidence }) => ({
              therapist,
              evidence,
            })),
            slots,
          });
          dirty.current = false;
          const preview = !!(
            openPreview &&
            onGenerate &&
            options.can_generate &&
            (create || plan?.enabled) &&
            result?.name
          );
          message.success(
            preview
              ? '规则已保存，请继续核对实际班次。'
              : '计划已保存，尚未生成或改动实际班次。',
          );
          onSaved();
          if (preview) onGenerate?.(result.name);
          return true;
        } catch (reason) {
          setError(errorMessage(reason));
          return false;
        } finally {
          busy.current = false;
          setSaving(false);
        }
      }}
    >
      {error && <Alert type="error" showIcon title={error} />}
      {plan?.hidden_links && (
        <Alert
          type="warning"
          title="部分关联人员或项目无权查看，当前计划仅供查看。"
        />
      )}
      {!create && (
        <section className={styles.summary} aria-label="当前计划摘要">
          <div className={styles.summaryTitle}>
            <h3>{title || (copy ? '计划副本' : '新排班计划')}</h3>
            {existing && plan && (
              <Space size={4}>
                <Tag color={plan.enabled ? 'green' : undefined}>
                  {plan.enabled ? '启用' : '停用'}
                </Tag>
                <Tag>版本 {plan.revision}</Tag>
              </Space>
            )}
          </div>
          <ProDescriptions
            column={{ xs: 1, sm: 2, md: 3 }}
            size="small"
            dataSource={{}}
            columns={[
              {
                title: '计划归属',
                render: () =>
                  [
                    options.companies.find((c) => c.value === company)?.label ||
                      company,
                    department,
                  ]
                    .filter(Boolean)
                    .join(' / ') || '待选择',
              },
              { title: '适用人员', render: () => `${people.length} 人` },
              { title: '每周班次', render: () => `${slots.length} 个时段` },
            ]}
          />
        </section>
      )}
      <PlanPanels
        create={create}
        tabBarGutter={0}
        className={styles.tabs}
        activeKey={tab}
        onChange={setTab}
        items={[
          {
            key: 'basic',
            label: '基本信息',
            forceRender: true,
            children: create ? (
              <>
                <ProCard
                  className={wizard.section}
                  title={
                    <span>
                      <ApartmentOutlined /> 计划归属
                    </span>
                  }
                >
                  <div className={wizard.identityFields}>{identityFields}</div>
                </ProCard>
                <WizardPeriod
                  form={form}
                  siteToday={options.site_today}
                  disabled={!editable}
                  onDirty={mark}
                />
              </>
            ) : !editable && plan ? (
              <OpsSection title="计划归属与有效期">
                <ProDescriptions
                  column={{ xs: 1, sm: 2 }}
                  size="small"
                  dataSource={plan}
                  columns={[
                    { title: '计划名称', dataIndex: 'plan_title' },
                    {
                      title: '有效期',
                      render: () => `${plan.starts_on} 至 ${plan.ends_on}`,
                    },
                    { title: '机构', dataIndex: 'company' },
                    { title: '医疗科室', dataIndex: 'department' },
                  ]}
                />
              </OpsSection>
            ) : (
              <OpsSection title="计划归属与有效期" columns={2}>
                {identityFields}
                <ProFormDateRangePicker
                  fieldProps={{
                    classNames: { popup: { root: calendar.datePopup } },
                    style: { width: '100%' },
                  }}
                  name="dates"
                  label="有效日期范围"
                  disabled={!editable}
                  rules={[{ required: true }]}
                />
              </OpsSection>
            ),
          },
          {
            key: 'people',
            label: `适用人员（${people.length}）`,
            forceRender: true,
            children: (
              <>
                {create ? (
                  <ProDescriptions
                    title="计划人员"
                    column={{ xs: 1, sm: 2 }}
                    size="small"
                    dataSource={{ department, total: `${people.length} 人` }}
                    columns={[
                      { title: '医疗科室', dataIndex: 'department' },
                      { title: '已选人员', dataIndex: 'total' },
                    ]}
                  />
                ) : (
                  <Alert
                    type="info"
                    showIcon
                    className={styles.scopeHint}
                    title={
                      company && department
                        ? '上班、值班须逐人填写资质核验依据。'
                        : '请先在基本信息中选择机构和医疗科室。'
                    }
                  />
                )}
                <OpsDetailTable<Person>
                  locale={
                    create
                      ? { emptyText: '请选择适用人员，或从治疗组加入成员' }
                      : undefined
                  }
                  rowKey={(r) => r.therapist || `hidden-${people.indexOf(r)}`}
                  dataSource={people}
                  search={false}
                  options={false}
                  pagination={{ defaultPageSize: 10, hideOnSinglePage: true }}
                  scroll={{ x: 700 }}
                  toolBarRender={() =>
                    editable
                      ? [
                          <Button
                            key="person"
                            aria-label="添加人员"
                            type={create ? 'primary' : 'default'}
                            icon={create ? <UserAddOutlined /> : undefined}
                            disabled={
                              !company || !department || people.length >= 100
                            }
                            onClick={() => setPersonEditor({})}
                          >
                            添加人员
                          </Button>,
                          <Button
                            key="team"
                            aria-label="从治疗组加入"
                            icon={create ? <TeamOutlined /> : undefined}
                            disabled={
                              !company || !department || people.length >= 100
                            }
                            onClick={() => setTeamImport(true)}
                          >
                            从治疗组加入
                          </Button>,
                        ]
                      : []
                  }
                  columns={[
                    {
                      title: '人员',
                      dataIndex: 'person',
                      render: (_, r) => (
                        <span className={styles.personName}>
                          <strong>
                            {r.person || r.therapist || '无权查看'}
                          </strong>
                          {r.therapist && r.person !== r.therapist && (
                            <small>{r.therapist}</small>
                          )}
                        </span>
                      ),
                    },
                    {
                      title: '资质核验依据',
                      dataIndex: 'evidence',
                      render: (_, p) =>
                        !p.therapist
                          ? '无权查看'
                          : p.evidence ||
                            (needsEvidence ? (
                              <Tag color="orange">待补充</Tag>
                            ) : (
                              '—'
                            )),
                    },
                    {
                      title: '操作',
                      valueType: 'option',
                      width: 130,
                      render: (_, person) =>
                        editable
                          ? [
                              <Button
                                key="edit"
                                type="link"
                                onClick={() =>
                                  setPersonEditor({
                                    index: people.findIndex(
                                      (r) => r.therapist === person.therapist,
                                    ),
                                  })
                                }
                              >
                                编辑
                              </Button>,
                              <Popconfirm
                                key="remove"
                                title={`将${person.person || person.therapist}移出本计划？`}
                                okText="移除"
                                cancelText="保留"
                                onConfirm={() => {
                                  setPeople((current) =>
                                    current.filter(
                                      (p) => p.therapist !== person.therapist,
                                    ),
                                  );
                                  mark();
                                }}
                              >
                                <Button type="link">移除</Button>
                              </Popconfirm>,
                            ]
                          : [],
                    },
                  ]}
                />
              </>
            ),
          },
          {
            key: 'slots',
            label: `每周班次（${slots.length}）`,
            forceRender: true,
            children: (
              <WeeklySchedule
                slots={slots}
                projectOptions={projectOptions}
                editable={Boolean(editable)}
                scoped={Boolean(company && department)}
                onAdd={(day) => setSlotEditor({ day })}
                onEdit={(index) => setSlotEditor({ index })}
                onRemove={(index) => {
                  setSlots((current) => current.filter((_, i) => i !== index));
                  mark();
                }}
              />
            ),
          },
          {
            key: 'generated',
            label: '生成记录',
            disabled: !existing,
            children:
              existing && plan?.can_view_generated ? (
                <OpsDetailTable<{
                  name: string;
                  person: string;
                  work_date: string;
                  starts_at: string;
                  ends_at: string;
                  work_kind: string;
                  projects: string[];
                  plan_revision: number;
                  enabled: number;
                }>
                  rowKey="name"
                  search={false}
                  options={false}
                  scroll={{ x: 900 }}
                  request={(params) =>
                    api('get_generated', {
                      name,
                      current: params.current,
                      page_size: params.pageSize,
                    })
                  }
                  columns={[
                    { title: '人员', dataIndex: 'person' },
                    {
                      title: '班次时段',
                      render: (_, row) => (
                        <span className={styles.personName}>
                          <strong>{row.work_date}</strong>
                          <small>
                            {row.starts_at.slice(11, 16)}–
                            {row.ends_at.slice(11, 16)}
                          </small>
                        </span>
                      ),
                    },
                    { title: '类型', dataIndex: 'work_kind', valueEnum: kinds },
                    {
                      title: '项目',
                      dataIndex: 'projects',
                      render: (_, r) => r.projects.join('、'),
                    },
                    { title: '原计划版本', dataIndex: 'plan_revision' },
                    {
                      title: '状态',
                      dataIndex: 'enabled',
                      valueEnum: { 0: '停用', 1: '启用' },
                    },
                    {
                      title: '操作',
                      valueType: 'option',
                      fixed: 'right',
                      width: 100,
                      render: (_, row) => (
                        <Button
                          type="link"
                          onClick={() => setSlotDetail(row.name)}
                        >
                          查看明细
                        </Button>
                      ),
                    },
                  ]}
                />
              ) : (
                <Alert
                  type="info"
                  title={
                    existing
                      ? '当前账号没有生成明细的读取权限。'
                      : '保存计划并明确生成后，可在这里查询实际班次。'
                  }
                />
              ),
          },
          {
            key: 'history',
            label: '操作记录',
            disabled: !existing,
            children:
              existing && name && plan ? <PlanHistory name={name} /> : null,
          },
        ]}
      />
      {create && tab === 'slots' ? (
        <ProCard
          className={`${wizard.section} ${wizard.review}`}
          title="保存前核对"
        >
          <ProDescriptions
            column={{ xs: 1, sm: 2 }}
            size="small"
            dataSource={{
              title,
              period:
                dates?.length === 2
                  ? dates
                      .map((date: string | dayjs.Dayjs) =>
                        dayjs(date).format('YYYY-MM-DD'),
                      )
                      .join(' 至 ')
                  : undefined,
              scope: `${department} · ${people.length} 人`,
              week: `每周 ${slots.length} 个时段`,
            }}
            columns={[
              { title: '计划名称', dataIndex: 'title' },
              { title: '有效期', dataIndex: 'period' },
              { title: '适用人员', dataIndex: 'scope' },
              { title: '每周班次', dataIndex: 'week' },
            ]}
          />
          {editable && reasonField}
          <small>保存规则不会改变已有班次，须核对后确认生成。</small>
        </ProCard>
      ) : existing && editable ? (
        reasonField
      ) : null}
      {personEditor && (
        <PersonEditor
          people={people}
          needsEvidence={needsEvidence}
          person={
            personEditor.index === undefined
              ? undefined
              : people[personEditor.index]
          }
          company={company}
          department={department}
          onClose={() => setPersonEditor(undefined)}
          onSave={(person) => {
            if (
              people.some(
                (r, i) =>
                  r.therapist === person.therapist && i !== personEditor.index,
              )
            ) {
              message.warning('该人员已在计划中');
              return;
            }
            setPeople((v) =>
              personEditor.index === undefined
                ? [...v, person]
                : v.map((r, i) => (i === personEditor.index ? person : r)),
            );
            mark();
            setPersonEditor(undefined);
          }}
        />
      )}
      {slotEditor && (
        <SlotEditor
          day={slotEditor.day}
          otherSlots={slots.filter((_, i) => i !== slotEditor.index)}
          slot={
            slotEditor.index === undefined ? undefined : slots[slotEditor.index]
          }
          company={company}
          department={department}
          projectOptions={projectOptions}
          staff={people.map((p) => p.therapist)}
          onClose={() => setSlotEditor(undefined)}
          onSave={(rows, labels) => {
            setProjectOptions(labels);
            setSlots((v) =>
              [...v.filter((_, i) => i !== slotEditor.index), ...rows].sort(
                (a, b) =>
                  a.weekday - b.weekday || a.start.localeCompare(b.start),
              ),
            );
            mark();
            setSlotEditor(undefined);
          }}
        />
      )}
      {teamImport && (
        <TeamImport
          asOf={
            dates?.[0] && dayjs(dates[0]).isAfter(options.site_today, 'day')
              ? dayjs(dates[0]).format('YYYY-MM-DD')
              : options.site_today
          }
          people={people}
          company={company}
          department={department}
          onClose={() => setTeamImport(false)}
          onSave={(rows) => {
            setPeople((v) => [
              ...v,
              ...rows.filter(
                (r) => !v.some((p) => p.therapist === r.therapist),
              ),
            ]);
            mark();
            setTeamImport(false);
          }}
        />
      )}
      {slotDetail && (
        <DetailDrawer
          name={slotDetail}
          onClose={() => setSlotDetail(undefined)}
        />
      )}
    </DrawerForm>
  );
}
