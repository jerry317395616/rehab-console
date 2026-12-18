import {
  ModalForm,
  ProFormCheckbox,
  ProFormDependency,
  ProFormSelect,
  ProFormText,
  ProFormTimePicker,
} from '@ant-design/pro-components';
import { Alert, App, Button, Form, Space, Spin, Tag } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { post } from '../ChargeCatalog/service';
import { OpsScope, OpsSection } from '../OpsWorkspace';
import useConfirmFormClose from '../useConfirmFormClose';
import {
  api,
  type Choice,
  choices,
  errorMessage,
  kinds,
  type Person,
  type Slot,
  weekdays,
} from './service';
import { availableKind } from './WeeklySchedule';

function useRuleDialog(onClose: () => void) {
  const changed = useRef(false);
  const confirmClose = useConfirmFormClose();
  return {
    open: true,
    modalProps: { destroyOnHidden: true },
    scrollToFirstError: { block: 'center' as const, focus: true },
    onValuesChange: () => {
      changed.current = true;
    },
    onOpenChange: (open: boolean) => {
      if (!open) confirmClose(changed.current, '放弃本次表单修改？', onClose);
    },
  };
}

function minutes(value: string) {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

export function SlotEditor({
  slot,
  day,
  otherSlots,
  staff,
  company,
  department,
  projectOptions,
  onClose,
  onSave,
}: {
  slot?: Slot;
  day?: number;
  otherSlots: Slot[];
  staff?: string[];
  company: string;
  department: string;
  projectOptions: Choice[];
  onClose: () => void;
  onSave: (rows: Slot[], labels: Choice[]) => void;
}) {
  const labels = useRef(projectOptions);
  const [matching, setMatching] = useState(false);
  const { message } = App.useApp();
  async function match() {
    setMatching(true);
    try {
      const rows = await post<Choice[]>('roster_batch', 'common', {
        company,
        department,
        staff,
      });
      if (!rows.length) {
        message.warning('当前人员没有共同可安排的项目，请检查人员项目对照。');
        return;
      }
      if (rows.length > 20) {
        message.warning('共同项目多于 20 项，请按本班业务手动选择。');
        return;
      }
      labels.current = [
        ...new Map(
          [...labels.current, ...rows].map((r) => [r.value, r]),
        ).values(),
      ];
      form.setFieldValue(
        'projects',
        rows.map((r) => r.value),
      );
      message.success(
        '已带出 ' + rows.length + ' 个共同可执行项目，可继续调整。',
      );
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setMatching(false);
    }
  }
  const [form] = Form.useForm();
  const dialog = useRuleDialog(onClose);
  return (
    <ModalForm
      {...dialog}
      form={form}
      name="roster-week-slot"
      title={slot ? '编辑每周班次' : '添加每周班次'}
      submitter={{
        searchConfig: { submitText: '应用时段', resetText: '取消' },
      }}
      initialValues={
        slot
          ? { ...slot, weekdays: [slot.weekday] }
          : {
              weekdays: day === undefined ? [0, 1, 2, 3, 4] : [day],
              start: '08:00',
              end: '12:00',
              kind: 'Work',
              projects: [],
            }
      }
      onFinish={async (values) => {
        const start = String(values.start).slice(0, 5),
          end = String(values.end).slice(0, 5);
        const duration = minutes(end) - minutes(start);
        const days = values.weekdays as number[];
        let issue = '';
        let field = 'end';
        if (duration <= 0 || duration > 12 * 60) {
          issue =
            '结束时间须晚于开始时间，单段最多 12 小时。跨日班次请按天拆分。';
        } else if (otherSlots.length + days.length > 56) {
          issue = '每周最多可设置 56 个时段，请减少所选星期。';
          field = 'weekdays';
        } else {
          const overlaps = otherSlots.filter(
            (other) =>
              days.includes(other.weekday) &&
              other.start < end &&
              other.end > start,
          );
          if (overlaps.length) {
            issue = `${overlaps
              .map((other) => {
                const label = weekdays[other.weekday as keyof typeof weekdays];
                const kind = kinds[other.kind as keyof typeof kinds];
                const projects = other.projects
                  .map(
                    (p) =>
                      labels.current.find((o) => o.value === p)?.label || p,
                  )
                  .join('、');
                return `${label} ${start}–${end} 与已有${kind} ${other.start}–${other.end}${projects ? `（${projects}）` : ''}重叠`;
              })
              .join('。')}。请调整起止时间或所选星期。`;
          }
        }
        if (issue) {
          form.setFields([{ name: field, errors: [issue] }]);
          form.scrollToField(field, { focus: true, block: 'center' });
          return false;
        }
        onSave(
          days.map((weekday) => ({
            weekday,
            start,
            end,
            kind: values.kind,
            projects: availableKind(values.kind) ? values.projects : [],
          })),
          labels.current,
        );
        return false;
      }}
    >
      <OpsScope company={company} department={department} />
      <OpsSection title="重复规则">
        <ProFormCheckbox.Group
          name="weekdays"
          label="每周重复"
          options={Object.entries(weekdays).map(([v, label]) => ({
            value: Number(v),
            label,
          }))}
          rules={[{ required: true, message: '至少选择一个星期' }]}
        />
      </OpsSection>
      <OpsSection title="班次时段" columns={2}>
        <ProFormTimePicker
          name="start"
          label="开始时间"
          fieldProps={{ format: 'HH:mm' }}
          rules={[{ required: true }]}
        />
        <ProFormTimePicker
          name="end"
          label="结束时间"
          fieldProps={{ format: 'HH:mm' }}
          rules={[{ required: true }]}
        />
        <ProFormSelect
          name="kind"
          label="工作类型"
          valueEnum={kinds}
          rules={[{ required: true }]}
        />
        <ProFormDependency name={['kind']}>
          {({ kind }) =>
            availableKind(kind) ? (
              <ProFormSelect
                name="projects"
                label="可安排治疗项目"
                extra={
                  !!staff?.length && (
                    <Button
                      type="link"
                      size="small"
                      onClick={match}
                      loading={matching}
                    >
                      带出适用人员共同授权项目
                    </Button>
                  )
                }
                rules={[
                  { required: true, message: '请选择可安排的治疗项目' },
                  {
                    type: 'array',
                    max: 20,
                    message: '每个时段最多可选 20 个项目',
                  },
                ]}
                params={{ company, department }}
                options={labels.current}
                request={async ({ keyWords }) => {
                  const found = await choices(
                    company,
                    department,
                    'project',
                    keyWords || '',
                  );
                  labels.current = [
                    ...new Map(
                      [...labels.current, ...found].map((o) => [o.value, o]),
                    ).values(),
                  ];
                  return found;
                }}
                fieldProps={{
                  mode: 'multiple',
                  showSearch: true,
                  filterOption: false,
                }}
              />
            ) : (
              <Alert type="info" showIcon title="该时段将标记为不可预约。" />
            )
          }
        </ProFormDependency>
      </OpsSection>
    </ModalForm>
  );
}

export function PersonEditor({
  person,
  people,
  needsEvidence,
  company,
  department,
  onClose,
  onSave,
}: {
  person?: Person;
  people: Person[];
  needsEvidence: boolean;
  company: string;
  department: string;
  onClose: () => void;
  onSave: (person: Person) => void;
}) {
  const selectedLabel = useRef(person?.person);
  const dialog = useRuleDialog(onClose);
  return (
    <ModalForm
      {...dialog}
      name="roster-plan-person"
      title={person ? '编辑适用人员' : '添加适用人员'}
      initialValues={person}
      submitter={{
        searchConfig: {
          submitText: person ? '应用修改' : '加入人员清单',
          resetText: '取消',
        },
      }}
      onFinish={async (values) => {
        onSave({
          therapist: values.therapist,
          person: selectedLabel.current || values.therapist,
          evidence: (values.evidence || '').trim(),
        });
        return false;
      }}
    >
      <OpsScope company={company} department={department} />
      <OpsSection title="人员与资质">
        <ProFormSelect
          name="therapist"
          label="治疗师"
          disabled={Boolean(person)}
          rules={[
            { required: true },
            {
              validator: (_, value) =>
                !person && people.some((p) => p.therapist === value)
                  ? Promise.reject(new Error('该治疗师已在本计划中'))
                  : Promise.resolve(),
            },
          ]}
          options={
            person
              ? [
                  {
                    value: person.therapist,
                    label: person.person || person.therapist,
                  },
                ]
              : []
          }
          params={{ company, department }}
          request={({ keyWords }) =>
            choices(company, department, 'person', keyWords || '')
          }
          fieldProps={{
            showSearch: true,
            filterOption: false,
            onChange: (_, option) => {
              if (option && !Array.isArray(option))
                selectedLabel.current = String(option.label);
            },
          }}
        />
        <ProFormText
          name="evidence"
          label="资质核验依据"
          extra="上班、值班须填写医院实际核验依据。"
          rules={[
            {
              required: needsEvidence,
              whitespace: true,
              message: '请填写该人员的资质核验依据',
            },
          ]}
          fieldProps={{ maxLength: 140, showCount: true }}
        />
      </OpsSection>
    </ModalForm>
  );
}

export function TeamImport({
  asOf,
  people,
  company,
  department,
  onClose,
  onSave,
}: {
  people: Person[];
  company: string;
  department: string;
  onClose: () => void;
  asOf: string;
  onSave: (people: Person[]) => void;
}) {
  const { message } = App.useApp();
  const dialog = useRuleDialog(onClose);
  const [form] = Form.useForm();
  const team = Form.useWatch('team', form);
  const [result, setResult] = useState<{
    team: string;
    rows: Person[];
    error?: string;
  }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!team) return;
    let current = true;
    setResult(undefined);
    api<Person[]>('team_people', { company, department, team, as_of: asOf })
      .then((rows) => {
        if (current) setResult({ team, rows });
      })
      .catch((reason) => {
        if (current) setResult({ team, rows: [], error: errorMessage(reason) });
      });
    return () => {
      current = false;
    };
  }, [team, company, department, attempt, asOf]);
  const ready = result && result.team === team;
  const existing = new Set(people.map((p) => p.therapist));
  const rows = ready ? result.rows : [];
  const additions = rows.filter((p) => !existing.has(p.therapist));
  const overLimit = people.length + additions.length > 100;
  return (
    <ModalForm
      {...dialog}
      form={form}
      name="roster-plan-team-import"
      title="从治疗组加入成员"
      submitter={{
        searchConfig: { submitText: '加入当前成员', resetText: '取消' },
        submitButtonProps: { disabled: !additions.length || overLimit },
      }}
      onFinish={async () => {
        if (!ready || !additions.length || overLimit) return false;
        onSave(additions);
        message.success(
          `已加入 ${additions.length} 人，跳过已有人员 ${rows.length - additions.length} 人`,
        );
        return false;
      }}
    >
      <OpsScope company={company} department={department} />
      <OpsSection title="选择治疗组">
        <ProFormSelect
          name="team"
          label="治疗组"
          rules={[{ required: true }]}
          params={{ company, department }}
          request={({ keyWords }) =>
            choices(company, department, 'team', keyWords || '')
          }
          fieldProps={{ showSearch: true, filterOption: false }}
          extra={`按 ${asOf} 当天在组成员加入。加入后按整份计划排班，成员变动请另行调整计划。`}
        />
        {team &&
          (!ready ? (
            <Spin aria-label="读取治疗组成员" />
          ) : result.error ? (
            <Alert
              type="error"
              title={result.error}
              action={
                <Button onClick={() => setAttempt((n) => n + 1)}>重试</Button>
              }
            />
          ) : (
            <Space orientation="vertical">
              <strong>
                待加入 {additions.length} 人 · 已在计划中{' '}
                {rows.length - additions.length} 人
              </strong>
              {rows.length ? (
                <Space wrap>
                  {rows.map((p) => (
                    <Tag
                      key={p.therapist}
                      color={existing.has(p.therapist) ? undefined : 'cyan'}
                    >
                      {p.person || p.therapist}
                      {existing.has(p.therapist) ? ' · 已加入' : ''}
                    </Tag>
                  ))}
                </Space>
              ) : (
                <Alert type="info" title="该日期没有符合条件的在组成员。" />
              )}
              {overLimit && (
                <Alert
                  type="warning"
                  title="加入后将超过 100 名人员，请单独选择。"
                />
              )}
            </Space>
          ))}
      </OpsSection>
    </ModalForm>
  );
}
