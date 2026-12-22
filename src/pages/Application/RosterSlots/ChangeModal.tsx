import {
  ModalForm,
  ProCard,
  ProFormDateRangePicker,
  ProFormDateTimePicker,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
  ProFormTimePicker,
} from '@ant-design/pro-components';
import { Alert, App, Button, Form } from 'antd';
import dayjs from 'dayjs';
import { useRef, useState } from 'react';
import calendar from '../DateRange.module.css';
import { OpsReview, OpsReviewSteps } from '../OpsWorkspace';
import styles from './SlotForms.module.css';
import SlotSummary, { slotTime } from './SlotSummary';
import {
  type Action,
  actions,
  api,
  type Choice,
  errorMessage,
  mutate,
  type Preview,
  type Row,
} from './service';

export default function ChangeModal({
  row,
  action,
  timezone,
  onClose,
  onSaved,
}: {
  row: Row;
  action: Action;
  timezone: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm();
  const range = Form.useWatch('candidate_dates', form);
  const useScheduledTime = Form.useWatch('project_effect', form) === 'time';
  const pickedProjects: string[] = Form.useWatch('projects', form) || [];
  const existingProjects = row.projects.map((project) => project.value);
  const appendOnly = row.progress === 'Ongoing';
  const hasAddedProject = pickedProjects.some(
    (project) => !existingProjects.includes(project),
  );
  const candidateStart = range?.[0]
    ? dayjs(range[0]).format('YYYY-MM-DD')
    : undefined;
  const candidateEnd = range?.[1]
    ? dayjs(range[1]).format('YYYY-MM-DD')
    : undefined;
  const [preview, setPreview] = useState<Preview>(),
    [error, setError] = useState<string>(),
    [working, setWorking] = useState(false);
  const secondVersion = useRef<string | undefined>(undefined);
  const [choiceError, setChoiceError] = useState<string>();
  const [retry, setRetry] = useState(0);
  const latestQuery = useRef(0);
  async function choices(
    method: 'people' | 'swap_options' | 'project_options',
    params: Record<string, unknown>,
  ) {
    const query = ++latestQuery.current;
    try {
      const result = await api<Choice[]>(method, params);
      if (query === latestQuery.current) setChoiceError(undefined);
      return result;
    } catch (reason) {
      if (query === latestQuery.current) setChoiceError(errorMessage(reason));
      return [];
    }
  }
  const busy = useRef(false);
  const { message } = App.useApp();
  const close = () => {
    if (!busy.current) onClose();
  };
  return (
    <ModalForm
      scrollToFirstError={{ block: 'center', focus: true }}
      name="roster-detail-change"
      title={
        action === 'disable' || action === 'enable'
          ? `${actions[action]}班次`
          : actions[action]
      }
      open
      form={form}
      width={720}
      initialValues={{
        start: row.starts_at.slice(11, 16),
        end: row.ends_at.slice(11, 16),
        evidence: action === 'enable' ? row.credential_reference : '',
        projects: action === 'projects' && !appendOnly ? existingProjects : [],
        project_effect: 'confirm',
        candidate_dates: [
          row.work_date,
          dayjs(row.work_date).add(30, 'day').format('YYYY-MM-DD'),
        ],
      }}
      modalProps={{
        rootClassName: styles.modal,
        centered: true,
        destroyOnHidden: true,
        closable: !working,
        keyboard: !working,
        mask: { closable: !working },
      }}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      onValuesChange={(changed) => {
        if ('candidate_dates' in changed) {
          form.setFieldValue('second_name', undefined);
          secondVersion.current = undefined;
        }
        setPreview(undefined);
        setError(undefined);
      }}
      submitter={{
        render: (props) => [
          <Button key="close" disabled={working} onClick={close}>
            关闭
          </Button>,
          preview ? (
            <Button
              key="edit"
              disabled={working}
              onClick={() => {
                setPreview(undefined);
                setError(undefined);
              }}
            >
              返回修改
            </Button>
          ) : (
            <Button
              key="preview"
              type="primary"
              loading={working}
              onClick={() => props.form?.submit()}
            >
              预览变更
            </Button>
          ),
          preview && (
            <Button
              key="confirm"
              type="primary"
              disabled={!preview?.can_confirm || working}
              loading={working && Boolean(preview)}
              onClick={async () => {
                if (!preview?.can_confirm || busy.current) return;
                busy.current = true;
                setWorking(true);
                setError(undefined);
                try {
                  await mutate('confirm_change', { token: preview.token });
                  message.success(`${actions[action]}已完成，班次历史已保留`);
                  onSaved();
                  onClose();
                } catch (reason) {
                  setError(errorMessage(reason));
                  setPreview(undefined);
                } finally {
                  busy.current = false;
                  setWorking(false);
                }
              }}
            >
              确认变更
            </Button>
          ),
        ],
      }}
      onFinish={async (values) => {
        if (busy.current || preview) return false;
        busy.current = true;
        setWorking(true);
        setError(undefined);
        setPreview(undefined);
        const data: Record<string, unknown> = {
          name: row.name,
          modified: row.modified,
          action,
          reason: values.reason,
        };
        if (action === 'adjust') {
          data.starts_at = `${row.work_date} ${String(values.start).slice(0, 5)}:00`;
          data.ends_at = `${row.work_date} ${String(values.end).slice(0, 5)}:00`;
        }
        if (action === 'replace') {
          data.therapist = values.therapist;
          data.evidence = values.evidence;
        }
        if (action === 'swap') {
          data.second_name = values.second_name;
          data.second_modified = secondVersion.current;
          data.evidence = values.evidence;
          data.second_evidence = values.second_evidence;
        }
        if (action === 'enable') data.evidence = values.evidence;
        if (action === 'projects') {
          data.projects = appendOnly
            ? [...new Set([...existingProjects, ...values.projects])]
            : values.projects;
          if (hasAddedProject) data.evidence = values.evidence;
          if (appendOnly && useScheduledTime) {
            data.effective_from = dayjs(values.effective_from).format(
              'YYYY-MM-DD HH:mm:00',
            );
          }
        }
        try {
          setPreview(await mutate<Preview>('preview_change', data));
        } catch (reason) {
          setError(errorMessage(reason));
        } finally {
          busy.current = false;
          setWorking(false);
        }
        return false;
      }}
    >
      <SlotSummary row={row} />
      <OpsReviewSteps preview={Boolean(preview)} />
      {error && <Alert type="error" showIcon title={error} />}
      <div hidden={Boolean(preview)} className={styles.inputPanel}>
        <ProCard title="变更内容" className={styles.card} size="small">
          {choiceError && (
            <Alert
              type="warning"
              showIcon
              title={
                {
                  swap: '换班候选班次加载失败',
                  projects: '治疗项目加载失败',
                  replace: '接替治疗师加载失败',
                }[action as 'swap' | 'projects' | 'replace']
              }
              description={choiceError}
              action={
                <Button size="small" onClick={() => setRetry((v) => v + 1)}>
                  重新加载
                </Button>
              }
            />
          )}
          {row.projects.length > 0 && (
            <p className={styles.projectScope}>
              班次项目 · {row.projects.map((p) => p.label).join('、')}
            </p>
          )}
          <div className={styles.formGrid}>
            {action === 'projects' && (
              <>
                <ProFormSelect
                  name="projects"
                  label={appendOnly ? '追加治疗项目' : '可安排治疗项目'}
                  rules={[
                    { required: true, message: '请选择治疗项目' },
                    {
                      type: 'array',
                      max: appendOnly ? 20 - existingProjects.length : 20,
                      message: '每个班次最多安排 20 个项目',
                    },
                  ]}
                  options={appendOnly ? undefined : row.projects}
                  params={{ name: row.name, retry }}
                  request={async ({ keyWords }) => {
                    const options = await choices('project_options', {
                      name: row.name,
                      keyword: keyWords || '',
                    });
                    return appendOnly
                      ? options.filter(
                          (p) => !existingProjects.includes(p.value),
                        )
                      : options;
                  }}
                  fieldProps={{
                    'aria-label': appendOnly
                      ? '追加治疗项目'
                      : '可安排治疗项目',
                    mode: 'multiple',
                    showSearch: true,
                    filterOption: false,
                    notFoundContent: choiceError
                      ? '请重新加载'
                      : '暂无可选治疗项目',
                  }}
                  disabled={working}
                />
                {appendOnly && (
                  <ProFormSelect
                    name="project_effect"
                    label="生效时间"
                    options={[
                      { value: 'confirm', label: '确认后首个整分钟生效' },
                      { value: 'time', label: '指定生效时间' },
                    ]}
                    allowClear={false}
                    disabled={working}
                  />
                )}
                {appendOnly && useScheduledTime && (
                  <ProFormDateTimePicker
                    name="effective_from"
                    label="指定生效时间"
                    fieldProps={{ format: 'YYYY-MM-DD HH:mm' }}
                    rules={[{ required: true, message: '请选择生效时间' }]}
                    disabled={working}
                  />
                )}
                {hasAddedProject && (
                  <ProFormText
                    name="evidence"
                    label="新增项目资质核验依据"
                    rules={[{ required: true, whitespace: true }, { max: 140 }]}
                    fieldProps={{ maxLength: 140 }}
                    disabled={working}
                  />
                )}
              </>
            )}
            {action === 'adjust' && (
              <>
                <ProFormTimePicker
                  name="start"
                  label="调整后开始时间"
                  fieldProps={{ format: 'HH:mm' }}
                  rules={[{ required: true }]}
                  disabled={working}
                />
                <ProFormTimePicker
                  name="end"
                  label="调整后结束时间"
                  fieldProps={{ format: 'HH:mm' }}
                  rules={[{ required: true }]}
                  disabled={working}
                />
              </>
            )}
            {action === 'replace' && (
              <ProFormSelect
                name="therapist"
                label="接替治疗师"
                rules={[{ required: true }]}
                params={{ name: row.name, retry }}
                request={({ keyWords }) =>
                  choices('people', {
                    name: row.name,
                    keyword: keyWords || '',
                  })
                }
                fieldProps={{
                  showSearch: true,
                  filterOption: false,
                  notFoundContent: choiceError
                    ? '请重新加载候选人员'
                    : '未找到符合条件的接替治疗师',
                }}
                disabled={working}
              />
            )}
            {action === 'swap' && (
              <>
                <ProFormDateRangePicker
                  fieldProps={{
                    classNames: { popup: { root: calendar.datePopup } },
                  }}
                  name="candidate_dates"
                  label="候选班次日期范围"
                  disabled={working}
                />
                <ProFormSelect
                  name="second_name"
                  label="交换的另一班次"
                  rules={[{ required: true }]}
                  params={{
                    name: row.name,
                    start: candidateStart,
                    end: candidateEnd,
                    retry,
                  }}
                  request={({ keyWords }) =>
                    choices('swap_options', {
                      name: row.name,
                      keyword: keyWords || '',
                      starts_on: candidateStart,
                      ends_on: candidateEnd,
                    })
                  }
                  fieldProps={{
                    showSearch: true,
                    filterOption: false,
                    notFoundContent: choiceError
                      ? '请重新加载候选班次'
                      : '该日期范围和搜索条件下没有可交换班次',
                    onChange: (_, option) => {
                      secondVersion.current =
                        option && !Array.isArray(option)
                          ? String(option.modified || '')
                          : undefined;
                    },
                  }}
                  disabled={working}
                />
              </>
            )}
            {(action === 'replace' ||
              action === 'swap' ||
              action === 'enable') && (
              <ProFormText
                name="evidence"
                label={
                  action === 'swap'
                    ? '接替第一班次的资质核验依据'
                    : '接替或恢复的资质核验依据'
                }
                rules={
                  row.projects.length
                    ? [{ required: true }, { max: 140 }]
                    : [{ max: 140 }]
                }
                disabled={working}
              />
            )}
            {action === 'swap' && (
              <ProFormText
                name="second_evidence"
                label="接替另一班次的资质核验依据"
                rules={[{ required: true }, { max: 140 }]}
                disabled={working}
              />
            )}
          </div>
          <ProFormTextArea
            name="reason"
            placeholder="填写本次调整的原因，供后续查阅"
            fieldProps={{
              maxLength: 1000,
              showCount: true,
              autoSize: { minRows: 2, maxRows: 4 },
            }}
            label="变更原因"
            rules={[
              {
                required: true,
                whitespace: true,
                message: '请填写本次变更原因',
              },
              { max: 1000 },
            ]}
            disabled={working}
          />
          <p className={styles.note}>
            {action === 'projects'
              ? appendOnly
                ? `正在进行的班次可追加项目。生效时间按站点时区（${timezone}）。`
                : `调整后的项目从班次开始时生效，采用站点时区（${timezone}）。`
              : `按站点时间（${timezone}）办理。患者预约和治疗任务需在对应工作台另行调整。`}
          </p>
        </ProCard>
      </div>
      {preview && (
        <OpsReview>
          <Alert
            type={preview.can_confirm ? 'success' : 'warning'}
            showIcon
            title={
              preview.can_confirm
                ? '校验通过，请核对变更内容'
                : '当前班次无法变更'
            }
            description={
              preview.issues.length ? (
                <ul className={styles.issues}>
                  {preview.issues.map((i) => (
                    <li key={i.name + i.message}>{i.message}</li>
                  ))}
                </ul>
              ) : undefined
            }
          />
          {preview.project_change && (
            <ProCard size="small" title="项目变更结果" className={styles.card}>
              <p>
                新增项目 ·{' '}
                {preview.project_change.added.map((p) => p.label).join('、') ||
                  '无'}
              </p>
              <p>
                移除项目 ·{' '}
                {preview.project_change.removed
                  .map((p) => p.label)
                  .join('、') || '无'}
              </p>
              <p>
                生效时段 ·{' '}
                {preview.project_change.effective_from?.slice(0, 16) ||
                  '确认后首个整分钟'}
                {' 至 '}
                {preview.project_change.ends_at.slice(0, 16)}
              </p>
              {preview.project_change.removed.length > 0 && (
                <p>
                  移除涉及 {preview.project_change.affected_tasks}{' '}
                  条未关闭的康复预约或任务
                  {preview.project_change.native_occupancy &&
                    '，另有原生预约或治疗记录待核对'}
                </p>
              )}
            </ProCard>
          )}
          {preview.changes.map((change) => (
            <ProCard
              className={styles.card}
              size="small"
              key={change.name}
              title={`${change.before.work_date} 班次`}
            >
              <div className={styles.compare}>
                {[change.before, change.after].map((record, index) => (
                  <section
                    key={index === 0 ? 'before' : 'after'}
                    data-new={index === 1}
                  >
                    <span className={styles.caption}>
                      {index === 0 ? '变更前' : '变更后'}
                    </span>
                    <strong>{record.person}</strong>
                    <b>{slotTime(record.starts_at, record.ends_at)}</b>
                    <span>{record.enabled ? '启用' : '停用'}</span>
                  </section>
                ))}
              </div>
              <p className={styles.note}>
                可安排项目 ·{' '}
                {change.after.projects.map((p) => p.label).join('、') || '无'}
              </p>
            </ProCard>
          ))}
          <div className={styles.rationale}>
            <strong>变更原因</strong>
            <span>{form.getFieldValue('reason')}</span>
          </div>
        </OpsReview>
      )}
    </ModalForm>
  );
}
