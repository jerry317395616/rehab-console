import { AuditOutlined } from '@ant-design/icons';
import {
  ModalForm,
  ProFormCheckbox,
  ProFormDateTimePicker,
  ProFormSelect,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { Alert, App, Button, Descriptions, Form } from 'antd';
import dayjs from 'dayjs';
import React, { useEffect, useRef, useState } from 'react';
import { statusOf } from '@/services/rehab/auth';
import {
  OpsDirectory,
  OpsReview,
  OpsReviewSteps,
  OpsSection,
} from '../OpsWorkspace';
import { changeLoadHint, loadChangeOptions } from './changeOptions';
import { errorMessage } from './service';
import { type Planning, type Task, taskPost } from './taskService';

type ChangeOptions = {
  task: Pick<Task, 'name' | 'modified'>;
  episodes: { name: string; title: string; status?: string }[];
  can_manage?: boolean;
  planning?: Planning;
  timezone: string;
};
type Slot = Pick<Task, 'starts_at' | 'ends_at' | 'room'>;
type ChangeFields = {
  episode: string;
  reason: string;
  notice_text?: string;
  next_step?: string;
  starts_at: dayjs.Dayjs;
  ends_at: dayjs.Dayjs;
  room: string;
  therapy_team?: string;
  booking_mode?: Task['rehab_booking_mode'];
  equipment_list?: string[];
  collaborators?: string[];
  acknowledged?: boolean;
  targets_confirmed?: boolean;
};
type Preview = {
  preview_token: string;
  source_task?: string;
  episode?: string;
  impacts: { object: string; current: string; handling: string }[];
  targets: { user: string; name: string; role: string }[];
};
const nextSteps = [
  { value: 'Replan', label: '待重新安排' },
  { value: 'MedicalReview', label: '医师复核' },
  { value: 'NoFurther', label: '本次无需安排' },
];
type Review = Preview & {
  slot?: Slot;
  details: { label: string; children: string; fullWidth?: boolean }[];
  payload: Record<string, unknown> & { request_id: string };
};
type Receipt = { task: string; action: string; change: string };
type Recovery = { found: false } | ({ found: true } & Receipt);
type ChangeProps = {
  task: Task;
  action: 'Reschedule' | 'Cancel';
  initialSlot?: Pick<
    Task,
    'starts_at' | 'ends_at' | 'room' | 'therapy_team'
  > & {
    equipment_list: string[];
    collaborators: string[];
  };
  onClose: () => void;
  onSaved: (slot?: Slot) => void;
};

function uncertain(error: unknown) {
  const status = statusOf(error);
  const keep = (
    error as { response?: { data?: { rehab_keep_request?: boolean } } }
  )?.response?.data?.rehab_keep_request;
  return keep || !status || status >= 500 || status === 408;
}

function changeProposal(
  task: Task,
  action: ChangeProps['action'],
  fields: ChangeFields,
  options: ChangeOptions,
) {
  const { episode, reason, next_step, room, starts_at, ends_at, booking_mode } =
    fields;
  const data = {
    action,
    name: task.name,
    expected_modified: task.modified,
    episode,
  };
  const details: Review['details'] = [
    {
      label: '疗程',
      children:
        options.episodes.find((row) => row.name === episode)?.title || episode,
    },
    { label: '变更原因', children: reason },
  ];
  if (action === 'Cancel') {
    details.push({
      label: '取消后去向',
      children:
        nextSteps.find((item) => item.value === next_step)?.label || '未选择',
    });
    return { data: { ...data, next_step }, details, slot: undefined };
  }
  const { planning } = options;
  const slot = {
    starts_at: dayjs(starts_at).format('YYYY-MM-DD HH:mm:00'),
    ends_at: dayjs(ends_at).format('YYYY-MM-DD HH:mm:00'),
    room,
  };
  const equipment = [...(fields.equipment_list || [])].sort();
  const collaborators = [...(fields.collaborators || [])];
  const team = fields.therapy_team || task.therapy_team;
  const resource = (name: string) =>
    planning?.resources.find((item) => item.name === name)?.resource_name ||
    name;
  const therapist = (name: string) =>
    planning?.therapists.find((item) => item.name === name)?.full_name || name;
  details.push(
    {
      label: '所选新时段',
      children: `${slot.starts_at.slice(0, 16)} 至 ${slot.ends_at.slice(0, 16)}（${options.timezone}）`,
      fullWidth: true,
    },
    { label: '治疗场地', children: resource(room) },
    { label: '治疗设备', children: equipment.map(resource).join('、') || '无' },
    {
      label: '治疗组',
      children:
        planning?.teams.find((item) => item.name === team)?.team_name ||
        team ||
        '未指定',
    },
    {
      label: '协作治疗师',
      children: collaborators.map(therapist).join('、') || '无',
    },
    {
      label: '安排方式',
      children: booking_mode === 'Onsite' ? '现场安排' : '提前预约',
    },
  );
  return {
    data: {
      ...data,
      ...slot,
      equipment: equipment[0] || null,
      equipment_list: equipment,
      collaborators,
      therapy_team: team,
      booking_mode,
    },
    slot,
    details,
  };
}

export default function TaskChange(props: ChangeProps) {
  return (
    <ChangeForm
      key={JSON.stringify([props.task.name, props.task.modified, props.action])}
      {...props}
    />
  );
}

function ChangeForm({
  task,
  action,
  initialSlot,
  onClose,
  onSaved,
}: ChangeProps) {
  const [form] = Form.useForm<ChangeFields>();
  const proposalVersion = useRef(0);
  const [retry, setRetry] = useState(0);
  const [options, setOptions] = useState<ChangeOptions>();
  const [preview, setPreview] = useState<Review>();
  const [error, setError] = useState<string>();
  const [recovery, setRecovery] = useState<'lookup' | 'retry'>();
  const [saving, setSaving] = useState(false);
  const feedback = useRef<HTMLDivElement>(null);
  const pending = useRef(false);
  const active = useRef(false);
  const { message } = App.useApp();
  const originalRoom =
    task.room_label ||
    options?.planning?.resources.find((room) => room.name === task.room)
      ?.resource_name ||
    task.room ||
    '未指定场地';
  const unavailable =
    options?.can_manage === false
      ? '当前账号没有预约变更权限，请联系管理员核对授权。'
      : options && !options.episodes.length
        ? '未找到可用的关联疗程。请联系接诊医师在「疗程与治疗计划」核对本次就诊与医嘱的关联和疗程状态，或请管理员核对读取权限。'
        : undefined;

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (!saving && (error || recovery)) {
      feedback.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [error, recovery, saving]);
  useEffect(() => {
    let current = true;
    setError(undefined);
    setOptions(undefined);
    loadChangeOptions(
      () =>
        taskPost<ChangeOptions>('schedule_change_api', 'get_options', {
          name: task.name,
        }),
      () => current,
    )
      .then((value: ChangeOptions) => {
        if (!current) return;
        const planning = value?.planning;
        if (
          !value?.task?.name ||
          !value.task.modified ||
          !value.timezone ||
          !Array.isArray(value.episodes) ||
          value.episodes.some((episode) => !episode?.name) ||
          (planning &&
            [planning.resources, planning.teams, planning.therapists].some(
              (rows) => !Array.isArray(rows),
            ))
        ) {
          setError(
            changeLoadHint(
              undefined,
              task.name,
              '返回的预约资料不完整，请重试。',
            ),
          );
          return;
        }
        if (
          value.task.name !== task.name ||
          (task.modified && value.task.modified !== task.modified)
        ) {
          setError(
            '预约信息已变化或无法核对，尚未提交变更。请关闭窗口，刷新预约记录后重新办理。',
          );
          return;
        }
        const episodes = value.episodes.filter(
          (item) =>
            action === 'Cancel' ||
            !['Ended', 'Closed'].includes(item.status || ''),
        );
        setOptions({ ...value, episodes });
        form.setFieldValue(
          'episode',
          episodes.length === 1 ? episodes[0].name : undefined,
        );
      })
      .catch((reason) => {
        if (current)
          setError(changeLoadHint(reason, task.name, errorMessage(reason)));
      });
    return () => {
      current = false;
    };
  }, [task.name, task.modified, action, form, retry]);

  function invalidate() {
    proposalVersion.current++;
    setPreview(undefined);
    setRecovery(undefined);
    setError(undefined);
    form.setFieldsValue({ acknowledged: false, targets_confirmed: false });
  }

  async function submitReview(review: Review) {
    const matches = (receipt?: Receipt) =>
      receipt?.task === task.name &&
      receipt.action === action &&
      Boolean(receipt.change);
    if (recovery !== 'lookup') {
      try {
        const receipt = await taskPost<Receipt>(
          'schedule_change_api',
          'confirm',
          {
            ...review.payload,
            acknowledged: true,
            targets_confirmed: true,
          },
        );
        if (matches(receipt)) return true;
      } catch (failure) {
        if (!uncertain(failure)) {
          if (!active.current) return false;
          invalidate();
          setError(errorMessage(failure));
          return false;
        }
      }
    }
    if (!active.current) return false;
    setRecovery('lookup');
    try {
      const receipt = await taskPost<Recovery>(
        'schedule_change_api',
        'recover',
        {
          request_id: review.payload.request_id,
        },
      );
      if (!active.current) return false;
      if (receipt?.found === true && matches(receipt)) return true;
      if (receipt?.found === false) {
        setRecovery('retry');
      } else {
        setError('返回的变更记录与本次预约不一致，请联系管理员核对。');
      }
    } catch (failure) {
      if (active.current) setError(errorMessage(failure));
    }
    return false;
  }
  return (
    <ModalForm<ChangeFields>
      disabled={saving || !!recovery || !options || !!unavailable}
      dateFormatter={false}
      scrollToFirstError={{ block: 'center', focus: true }}
      open
      form={form}
      title={action === 'Cancel' ? '取消预约与影响确认' : '改约与影响确认'}
      loading={!options && !error}
      width={760}
      modalProps={{
        destroyOnHidden: true,
        closable: !saving,
        keyboard: !saving,
        mask: { closable: false },
      }}
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
      initialValues={{
        starts_at: dayjs(initialSlot?.starts_at || task.starts_at),
        ends_at: dayjs(initialSlot?.ends_at || task.ends_at),
        room: initialSlot?.room || task.room,
        equipment_list:
          initialSlot?.equipment_list ||
          task.rehab_equipments?.map((r) => r.equipment) ||
          (task.equipment ? [task.equipment] : []),
        collaborators:
          initialSlot?.collaborators ||
          task.rehab_collaborators?.map((r) => r.therapist) ||
          [],
        therapy_team: initialSlot?.therapy_team || task.therapy_team,
        booking_mode: task.rehab_booking_mode || 'Advance',
      }}
      onValuesChange={(changes) => {
        if (
          Object.keys(changes).some(
            (key) => !['acknowledged', 'targets_confirmed'].includes(key),
          )
        ) {
          if (!saving && !recovery) invalidate();
        }
      }}
      submitter={{
        resetButtonProps: { disabled: saving },
        submitButtonProps: {
          disabled: !options || Boolean(unavailable) || saving,
        },
        searchConfig: {
          submitText:
            recovery === 'lookup'
              ? '查询原请求结果'
              : recovery === 'retry'
                ? '用原请求重试'
                : preview
                  ? '确认影响并保存'
                  : '预览实际影响',
        },
      }}
      onFinish={async (values) => {
        if (!options || unavailable || pending.current || !active.current)
          return false;
        pending.current = true;
        setError(undefined);
        const version = proposalVersion.current;
        let saved = false;
        try {
          if (preview) {
            if (!values.acknowledged || !values.targets_confirmed) return false;
            setSaving(true);
            saved = await submitReview(preview);
          } else {
            const { data, slot, details } = changeProposal(
              task,
              action,
              values,
              options,
            );
            const { episode, reason, notice_text } = values;
            const result = await taskPost<Preview>(
              'schedule_change_api',
              'preview',
              data,
            );
            if (!active.current || proposalVersion.current !== version)
              return false;
            if (
              !result?.preview_token ||
              !Array.isArray(result.impacts) ||
              !Array.isArray(result.targets) ||
              (result.source_task && result.source_task !== task.name) ||
              (result.episode && result.episode !== episode)
            ) {
              setError('预览结果与当前预约不一致，请重新加载预约。');
              return false;
            }
            setPreview({
              ...result,
              slot,
              details,
              payload: {
                ...data,
                preview_token: result.preview_token,
                reason,
                notice_text,
                request_id: crypto.randomUUID(),
              },
            });
          }
        } catch (failure) {
          if (active.current && proposalVersion.current === version)
            setError(errorMessage(failure));
        } finally {
          if (!saved) pending.current = false;
          if (active.current) setSaving(false);
        }
        if (!saved || !active.current) return false;
        message.success('预约变更已保存');
        onSaved(preview?.slot);
        return true;
      }}
    >
      {(unavailable || (error && !recovery)) && (
        <div ref={feedback} role="alert">
          <Alert
            type={unavailable ? 'warning' : 'error'}
            showIcon
            title={unavailable || error}
            action={
              !options || unavailable ? (
                <Button disabled={false} onClick={() => setRetry((v) => v + 1)}>
                  重试
                </Button>
              ) : undefined
            }
          />
        </div>
      )}
      <OpsReviewSteps preview={Boolean(preview)} />
      <OpsSection title="当前预约">
        <Descriptions
          size="small"
          column={{ xs: 1, sm: 2 }}
          items={[
            { key: 'patient', label: '患者', children: task.patient_name },
            { key: 'order', label: '康复医嘱', children: task.rehab_order },
            {
              key: 'prior',
              label: '原预约',
              children: `${task.starts_at.slice(0, 16)} 至 ${task.ends_at.slice(0, 16)} · ${originalRoom}`,
            },
          ]}
        />
      </OpsSection>
      <OpsSection
        title={action === 'Cancel' ? '疗程与取消后安排' : '新时段与治疗资源'}
        columns={2}
      >
        <ProFormSelect
          name="episode"
          label="关联康复疗程"
          allowClear={false}
          options={options?.episodes.map((r) => ({
            value: r.name,
            label: r.title || r.name,
          }))}
          rules={[{ required: true }]}
        />
        {action === 'Cancel' ? (
          <ProFormSelect
            name="next_step"
            label="取消后去向"
            options={nextSteps}
            rules={[{ required: true }]}
          />
        ) : (
          <>
            <ProFormDateTimePicker
              name="starts_at"
              label={`开始时间（${options?.timezone || '站点时间'}）`}
              fieldProps={{
                format: 'YYYY-MM-DD HH:mm',
                showTime: { format: 'HH:mm' },
              }}
              rules={[{ required: true }]}
            />
            <ProFormDateTimePicker
              name="ends_at"
              label="结束时间（站点时间）"
              fieldProps={{
                format: 'YYYY-MM-DD HH:mm',
                showTime: { format: 'HH:mm' },
              }}
              rules={[{ required: true }]}
            />
            <ProFormSelect
              name="collaborators"
              label="协作治疗师"
              mode="multiple"
              options={options?.planning?.therapists.map((r) => ({
                value: r.name,
                label: r.full_name || r.name,
              }))}
            />
            <ProFormSelect
              name="room"
              label="治疗场地"
              options={options?.planning?.resources
                .filter((r) => r.resource_type === 'Room')
                .map((r) => ({ value: r.name, label: r.resource_name }))}
              rules={[{ required: true }]}
            />
            <ProFormSelect
              name="equipment_list"
              label="全部治疗设备"
              mode="multiple"
              options={options?.planning?.resources
                .filter((r) => r.resource_type === 'Equipment')
                .map((r) => ({ value: r.name, label: r.resource_name }))}
            />
            <ProFormSelect
              name="therapy_team"
              label="治疗组"
              allowClear={false}
              options={options?.planning?.teams.map((r) => ({
                value: r.name,
                label: r.team_name,
              }))}
            />
            <ProFormSelect
              name="booking_mode"
              label="安排方式"
              allowClear={false}
              options={[
                { value: 'Advance', label: '提前预约' },
                { value: 'Onsite', label: '现场安排' },
              ]}
            />
          </>
        )}
      </OpsSection>
      <OpsSection title="变更说明">
        <ProFormTextArea
          name="reason"
          label="变更原因"
          rules={[{ required: true }]}
          fieldProps={{ maxLength: 2000 }}
        />
        <ProFormTextArea
          name="notice_text"
          label="通知说明"
          fieldProps={{ maxLength: 2000 }}
        />
      </OpsSection>
      {preview && (
        <OpsReview>
          <Descriptions
            title={action === 'Cancel' ? '取消安排核对' : '新预约核对'}
            size="small"
            column={{ xs: 1, sm: 2 }}
            items={preview.details.map(({ fullWidth, ...item }) => ({
              ...item,
              key: item.label,
              span: fullWidth ? 'filled' : 1,
            }))}
          />
          <OpsDirectory<Preview['impacts'][number]>
            heading="变更影响"
            icon={<AuditOutlined />}
            emptyMessage="没有需列出的影响项"
            toolBarRender={false}
            rowKey="object"
            dataSource={preview.impacts}
            search={false}
            options={false}
            pagination={false}
            columns={[
              { title: '影响对象', dataIndex: 'object' },
              { title: '当前情况', dataIndex: 'current' },
              { title: '处理方式', dataIndex: 'handling' },
            ]}
          />
          <Alert
            type="info"
            showIcon
            title="站内通知对象"
            description={
              preview.targets.map((r) => `${r.name}（${r.role}）`).join('、') ||
              '当前没有可通知对象'
            }
          />
          <ProFormCheckbox
            name="acknowledged"
            rules={[
              {
                validator: async (_, value) => {
                  if (!value) throw new Error('请确认影响范围');
                },
              },
            ]}
          >
            已核对影响范围
          </ProFormCheckbox>
          <ProFormCheckbox
            name="targets_confirmed"
            rules={[
              {
                validator: async (_, value) => {
                  if (!value) throw new Error('请确认通知对象');
                },
              },
            ]}
          >
            已核对通知对象
          </ProFormCheckbox>
        </OpsReview>
      )}
      {recovery && !saving && (
        <div ref={feedback} role="alert">
          <Alert
            showIcon
            type="warning"
            title={
              recovery === 'lookup'
                ? '保存结果待核实，请查询原请求结果'
                : '暂未查到变更记录，可用原请求重试'
            }
            description={`${error || ''}请勿另建变更。请求编号 ${preview?.payload.request_id}`}
          />
        </div>
      )}
    </ModalForm>
  );
}
