import {
  ModalForm,
  ProCard,
  ProDescriptions,
  ProFormDateTimePicker,
  ProFormSelect,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { Alert, App, Button, Flex, Form, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { OpsReview, OpsReviewSteps, OpsSection } from '../OpsWorkspace';
import styles from './dispatch.module.css';
import {
  type Action,
  actions,
  api,
  type Choice,
  errorMessage,
  mutate,
  type Options,
  type Preview,
  type Row,
} from './service';

function availabilityLabel(choice: Choice) {
  if (choice.availability === 'gap' && choice.first_gap)
    return `预计空档 ${dayjs(choice.first_gap).format('MM-DD HH:mm')}`;
  switch (choice.availability) {
    case 'no_shift':
      return '未查到该项目的已核验班次';
    case 'no_window':
      return '班次与医嘱或项目时段不匹配';
    case 'occupied':
      return '患者或治疗师时段不可用';
    case 'frequency':
      return '请核对医嘱次数、频次和治疗间隔';
    case 'shift_only':
      return '班次匹配，预约占用待核实';
    case 'no_staff':
      return '此项目不要求治疗师排班';
    case 'outside':
      return '已超出可安排日期';
    case 'no_duration':
      return '请核对医嘱或项目时长';
    default:
      return '当前未能核实班次和占用';
  }
}

function Availability({ choice }: { choice: Choice }) {
  const {
    from_date: from,
    through_date: to,
    duration,
    visible_booked_minutes: busy,
  } = choice;
  const range = from && to ? (from === to ? from : `${from} 至 ${to}`) : '';
  return (
    <div className={styles.availability} role="status">
      <Flex gap={8} wrap align="center">
        <Tag color={choice.first_gap ? 'cyan' : 'default'}>
          {availabilityLabel(choice)}
        </Tag>
        {range && <span>{range}</span>}
        {duration != null && <span>单次 {duration} 分钟</span>}
        {busy != null && <span>可见主责预约 {busy} 分钟</span>}
      </Flex>
      <Typography.Text type="secondary">
        仅供分派参考。预约时将核对患者、人员、场地、设备和医嘱限制。
      </Typography.Text>
    </div>
  );
}

export default function ChangeModal({
  row,
  action,
  options,
  onClose,
  onSaved,
}: {
  row: Row;
  action: Action;
  options: Options;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm();
  const choose = action === 'assign' || action === 'adjust';
  const [loadingTime, setLoadingTime] = useState(choose);
  const [clockAttempt, setClockAttempt] = useState(0);
  const [clockError, setClockError] = useState<string>();
  const [lookupError, setLookupError] = useState<string>();
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [teamAttempt, setTeamAttempt] = useState(0);
  const [teamError, setTeamError] = useState<string>();
  const teamLookup = useRef(0);
  const team = Form.useWatch('team', form),
    effective = Form.useWatch('effective_from', form);
  const at =
    effective && !loadingTime
      ? dayjs(effective).format('YYYY-MM-DD HH:mm:00')
      : undefined;
  const [preview, setPreview] = useState<Preview>(),
    [error, setError] = useState<string>(),
    [working, setWorking] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [recommendations, recommend] = useState<Choice[]>([]);
  const [candidate, setCandidate] = useState<Choice>();
  const busy = useRef(false);
  const lookup = useRef(0);
  const { message } = App.useApp();
  const close = () => {
    if (!busy.current) onClose();
  };
  useEffect(() => {
    if (!choose) return;
    let active = true;
    api<Options>('get_options')
      .then(({ site_now }) => {
        if (!active) return;
        const earliest = dayjs(site_now).add(5, 'minute');
        form.setFieldValue(
          'effective_from',
          dayjs(row.starts_on).isAfter(earliest)
            ? `${row.starts_on} 00:00:00`
            : earliest.format('YYYY-MM-DD HH:mm:00'),
        );
      })
      .catch((reason) => active && setClockError(errorMessage(reason)))
      .finally(() => active && setLoadingTime(false));
    return () => {
      active = false;
    };
  }, [choose, clockAttempt, form, row.starts_on]);
  return (
    <ModalForm
      scrollToFirstError={{ block: 'center', focus: true }}
      name="treatment-dispatch-change"
      title={actions[action]}
      open
      form={form}
      width="min(760px, calc(100vw - 24px))"
      initialValues={{ team: row.team }}
      modalProps={{
        destroyOnHidden: true,
        centered: true,
        styles: {
          body: {
            maxHeight: 'calc(100dvh - 164px)',
            overflowY: 'auto',
            paddingInlineEnd: 4,
          },
          footer: {
            display: 'flex',
            gap: 6,
            justifyContent: 'flex-end',
            flexWrap: 'wrap',
          },
        },
        closable: !working,
        keyboard: !working,
        mask: { closable: false },
      }}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      onValuesChange={(changed) => {
        setPreview(undefined);
        setError(undefined);
        if ('team' in changed || 'effective_from' in changed) {
          lookup.current += 1;
          setLookupError(undefined);
          recommend([]);
          form.setFieldValue('therapist', undefined);
          setCandidate(undefined);
        }
      }}
      submitter={{
        render: (props) => [
          <Button key="close" disabled={working} onClick={close}>
            关闭
          </Button>,
          <Button
            key="preview"
            type={preview ? 'default' : 'primary'}
            disabled={working || loadingTime}
            loading={working && !preview}
            onClick={() => props.form?.submit()}
          >
            {preview ? '重新预览' : '预览变更'}
          </Button>,
          <Button
            key="confirm"
            type="primary"
            disabled={!preview?.can_confirm || working}
            danger={action === 'clear' || action === 'withdraw'}
            loading={working && Boolean(preview)}
            onClick={async () => {
              if (!preview?.can_confirm || busy.current) return;
              busy.current = true;
              setWorking(true);
              setError(undefined);
              try {
                await mutate('confirm_change', { token: preview.token });
                message.success(`${actions[action]}已完成，已有预约保持原安排`);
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
          </Button>,
        ],
      }}
      onFinish={async (values) => {
        if (busy.current) return false;
        busy.current = true;
        setWorking(true);
        setError(undefined);
        setPreview(undefined);
        const data: Record<string, unknown> = {
          name: row.name,
          modified: row.modified,
          assignment_token: row.assignment_token,
          action,
          reason: values.reason,
        };
        if (choose || action === 'enqueue') data.team = values.team;
        if (choose) {
          data.therapist = values.therapist;
          data.effective_from = dayjs(values.effective_from).format(
            'YYYY-MM-DD HH:mm:00',
          );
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
      <ProCard size="small" variant="outlined" className={styles.changeSummary}>
        <Flex vertical gap={5}>
          <Flex justify="space-between" align="center" wrap gap={6}>
            <h3>{row.patient_name || row.patient}</h3>
            <Tag>{row.name}</Tag>
          </Flex>
          <Typography.Text strong>{row.therapy_type}</Typography.Text>
          <Flex gap="4px 16px" wrap>
            <Typography.Text type="secondary">
              {[row.company, row.clinical_department]
                .filter(Boolean)
                .join(' · ')}
            </Typography.Text>
            {row.starts_on && (
              <Typography.Text type="secondary">
                医嘱有效期 {row.starts_on}
                {row.ends_on ? ` 至 ${row.ends_on}` : ' 起'}
              </Typography.Text>
            )}
          </Flex>
        </Flex>
      </ProCard>
      <OpsReviewSteps preview={Boolean(preview)} />
      {error && <Alert type="error" showIcon title={error} />}
      {clockError && (
        <Alert
          type="warning"
          showIcon
          title="未能读取站点时间"
          description={clockError}
          action={
            <Button
              size="small"
              disabled={working || loadingTime}
              onClick={() => {
                lookup.current += 1;
                setClockError(undefined);
                setLoadingTime(true);
                setPreview(undefined);
                setCandidate(undefined);
                form.setFieldsValue({
                  effective_from: undefined,
                  therapist: undefined,
                });
                setClockAttempt((attempt) => attempt + 1);
              }}
            >
              刷新生效时间
            </Button>
          }
        />
      )}
      {(choose || action === 'enqueue') && (
        <OpsSection title="分派设置" columns={2}>
          {(choose || action === 'enqueue') && (
            <ProFormSelect
              name="team"
              label="治疗组"
              extra={
                row.execution_role_label &&
                `执行人员须${row.execution_role_label}`
              }
              rules={[{ required: true }]}
              params={{ name: row.name, teamAttempt }}
              request={async ({ keyWords }) => {
                const id = ++teamLookup.current;
                setTeamError(undefined);
                try {
                  const teams = await api<Choice[]>('teams', {
                    name: row.name,
                    keyword: keyWords || '',
                  });
                  if (teamLookup.current !== id) return [];
                  return teams.map((team) => ({
                    ...team,
                    label: team.recommended
                      ? `${team.label} · 推荐`
                      : team.label,
                  }));
                } catch (failure) {
                  if (teamLookup.current === id)
                    setTeamError(errorMessage(failure));
                  return [];
                }
              }}
              fieldProps={{
                'aria-label': '治疗组',
                showSearch: true,
                filterOption: false,
                notFoundContent: teamError
                  ? '治疗组查询失败'
                  : '没有匹配的治疗组，请核对机构、科室和治疗组状态。',
              }}
              disabled={working}
            />
          )}
          {choose && (
            <>
              <ProFormDateTimePicker
                name="effective_from"
                label="分派生效时间"
                extra={`站点时区 ${options.timezone}`}
                rules={[{ required: true }]}
                fieldProps={{
                  format: 'YYYY-MM-DD HH:mm',
                  placeholder: loadingTime
                    ? '正在读取站点时间'
                    : '请选择生效时间',
                }}
                disabled={working || loadingTime}
              />
              <div className={styles.therapist}>
                <ProFormSelect
                  name="therapist"
                  label="责任治疗师"
                  rules={[{ required: true }]}
                  params={{ team, at, lookupAttempt }}
                  extra={
                    !team || !at
                      ? '选择治疗组和生效时间后查询候选人。'
                      : '从生效日起在医嘱有效期内估算最多 7 天，优先展示较早的空档。场地、设备和频次等以预约时核验为准。'
                  }
                  request={async ({ keyWords }) => {
                    if (!team || !at) return [];
                    const requestId = ++lookup.current;
                    recommend([]);
                    setLookupError(undefined);
                    try {
                      const choices = await api<Choice[]>('people', {
                        name: row.name,
                        team,
                        effective_from: at,
                        keyword: keyWords || '',
                      });
                      if (requestId !== lookup.current) return [];
                      recommend(
                        choices
                          .filter(
                            (c) => c.availability === 'gap' && c.first_gap,
                          )
                          .slice(0, 3),
                      );
                      return choices;
                    } catch (reason) {
                      if (requestId === lookup.current)
                        setLookupError(errorMessage(reason));
                      return [];
                    }
                  }}
                  fieldProps={{
                    'aria-label': '责任治疗师',
                    onOpenChange: setChoosing,
                    showSearch: true,
                    filterOption: false,
                    notFoundContent: lookupError
                      ? '候选人查询失败'
                      : '无匹配的治疗师。请核对治疗组成员有效期、人员项目对照及本次生效时间。',
                    placeholder: '搜索治疗师姓名',
                    optionRender: (option) => {
                      const choice = option.data as Choice;
                      return (
                        <Flex
                          align="center"
                          justify="space-between"
                          gap={8}
                          wrap
                        >
                          <Typography.Text strong>
                            {choice.label}
                          </Typography.Text>
                          <Tag color={choice.first_gap ? 'cyan' : 'default'}>
                            {availabilityLabel(choice)}
                          </Tag>
                        </Flex>
                      );
                    },
                    onChange: (_, option) =>
                      setCandidate(
                        option && !Array.isArray(option)
                          ? (option as Choice)
                          : undefined,
                      ),
                  }}
                  disabled={working || loadingTime || !team || !at}
                />
              </div>
              {lookupError && (
                <Alert
                  className={styles.lookupError}
                  type="warning"
                  showIcon
                  title="无法查询责任治疗师"
                  description={lookupError}
                  action={
                    <Button
                      size="small"
                      disabled={working}
                      onClick={() => setLookupAttempt((value) => value + 1)}
                    >
                      重试
                    </Button>
                  }
                />
              )}
              {!choosing &&
                !!recommendations.length &&
                !lookupError &&
                !candidate &&
                team &&
                at && (
                  <div className={styles.availability}>
                    <Flex vertical gap={6}>
                      <Typography.Text strong>推荐治疗师</Typography.Text>
                      <Typography.Text type="secondary">
                        按当前候选的最早预计空档排序，同一时刻优先可见主责预约较少者。点击选用后仍需预览确认。
                      </Typography.Text>
                      {recommendations.map((choice) => (
                        <Flex key={choice.value} gap={6} align="center" wrap>
                          <Button
                            size="small"
                            disabled={working || loadingTime}
                            onClick={() => {
                              form.setFieldValue('therapist', choice.value);
                              setPreview(undefined);
                              setError(undefined);
                              setCandidate(choice);
                            }}
                          >
                            选用 {choice.label}
                          </Button>
                          <Tag color="cyan">{availabilityLabel(choice)}</Tag>
                          {choice.visible_booked_minutes != null && (
                            <span>
                              可见主责预约 {choice.visible_booked_minutes} 分钟
                            </span>
                          )}
                        </Flex>
                      ))}
                    </Flex>
                  </div>
                )}
              {candidate && !lookupError && <Availability choice={candidate} />}
            </>
          )}
          {teamError && (
            <Alert
              className={styles.lookupError}
              type="warning"
              showIcon
              title="无法查询治疗组"
              description={teamError}
              action={
                <Button
                  size="small"
                  disabled={working}
                  onClick={() => setTeamAttempt((attempt) => attempt + 1)}
                >
                  重新查询治疗组
                </Button>
              }
            />
          )}
        </OpsSection>
      )}
      <OpsSection title="办理说明">
        <ProFormTextArea
          name="reason"
          rules={[
            { required: true, whitespace: true, message: '请填写办理原因' },
            { max: 1000 },
          ]}
          fieldProps={{
            placeholder: '填写本次分派变更的原因',
            'aria-label': '办理说明',
            rows: 3,
            maxLength: 1000,
          }}
          disabled={working}
        />
      </OpsSection>
      {preview && (
        <OpsReview>
          <div className={styles.reviewStack}>
            <div className={styles.previewGrid}>
              <ProCard size="small" variant="outlined" title="当前责任">
                <ProDescriptions
                  column={1}
                  columns={[
                    {
                      title: '责任治疗师',
                      render: () => preview.before.responsibility,
                    },
                    {
                      title: '治疗组',
                      render: () => preview.before.team_label,
                    },
                    {
                      title: '生效时间',
                      render: () => preview.before.effective_from || '—',
                    },
                  ]}
                />
              </ProCard>
              <ProCard size="small" variant="outlined" title="确认后">
                <ProDescriptions
                  column={1}
                  columns={[
                    {
                      title: '责任治疗师',
                      render: () => preview.after.responsibility || '撤回待办',
                    },
                    {
                      title: '治疗组',
                      render: () => preview.after.team_label || '—',
                    },
                    {
                      title: '生效时间',
                      render: () =>
                        preview.after.effective_from || '确认后生效',
                    },
                  ]}
                />
              </ProCard>
            </div>
            {preview.warnings.map((warning) => (
              <Alert key={warning} type="warning" showIcon title={warning} />
            ))}
          </div>
        </OpsReview>
      )}
    </ModalForm>
  );
}
