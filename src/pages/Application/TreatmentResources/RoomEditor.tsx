import {
  ClockCircleOutlined,
  CopyOutlined,
  EnvironmentOutlined,
} from '@ant-design/icons';
import {
  DrawerForm,
  ProCard,
  ProFormCheckbox,
  ProFormDigit,
  ProFormList,
  ProFormSelect,
  ProFormSwitch,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { Alert, App, Form, Spin, Tag } from 'antd';
import { useEffect, useRef, useState } from 'react';
import {
  type Area,
  api,
  choices,
  type Directory,
  days,
  errorMessage,
  type Impact,
  impact,
  initialScope,
  links,
  type Profile,
  type Resource,
  type Room,
  type Scope,
  save,
  saveArea,
  workspace,
} from './service';
import s from './workspace.module.css';

export type Editor =
  | { kind: 'room'; source?: Resource; copy?: boolean }
  | { kind: 'area'; source?: Area };
const required = [{ required: true, message: '请填写或选择此项' }];
type Pick = { value: string; label: string };
const times = Array.from({ length: 96 }, (_, i) =>
  [Math.floor(i / 4), (i % 4) * 15]
    .map((n) => String(n).padStart(2, '0'))
    .join(':'),
);
const timeProps = { type: 'time', step: 60, list: 'resource-times' };
const defaults = { start: '08:00', end: '17:00', days: [1, 2, 3, 4, 5] };

function ImpactNotice({ value }: { value: Impact }) {
  return (
    <Alert
      showIcon
      type={value.blocked.length ? 'warning' : 'info'}
      title={
        value.blocked.length
          ? value.blocked.join(' ')
          : '未发现阻止此次变更的在用记录'
      }
      description={
        value.counts
          ? `可见未关闭任务 ${value.counts.tasks} 条，其中未来预约 ${value.counts.future} 条。已有预约不会自动取消或转移。`
          : '已按完整业务范围检查，当前账号无权查看任务数量。'
      }
    />
  );
}

export default function RoomEditor({
  editor,
  options,
  scope,
  onClose,
  onSaved,
}: {
  editor: Editor;
  options: Directory;
  scope: Scope;
  onClose: () => void;
  onSaved: () => void;
}) {
  const room = editor.kind === 'room';
  const copy = room && editor.copy;
  const existing = !!editor.source && !copy;
  const source = editor.source;
  const [form] = Form.useForm();
  const company = Form.useWatch('company', form);
  const department = Form.useWatch('department', form);
  const enabled = Form.useWatch('enabled', form);
  const bookable = Form.useWatch(['profile', 'bookable'], form);
  const [loading, setLoading] = useState(!!(room && source));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [review, setReview] = useState<Impact>();
  const [ready, setReady] = useState(!loading);
  const working = useRef(false);
  const dirty = useRef(false);
  const { message, modal } = App.useApp();
  const allowed = (field: keyof Room) =>
    !room || options.write_fields.some((f) => f === field);
  const writablePolicy = room && allowed('enabled');
  const target = initialScope(source || scope, options);
  const init =
    editor.kind === 'area' && editor.source
      ? { ...editor.source, enabled: !!editor.source.enabled }
      : {
          ...target,
          enabled: true,
          profile: {
            capacity: 1,
            kind: '综合治疗',
            bookable: true,
            hours: [],
            projects: [],
          },
        };
  useEffect(() => {
    let live = true;
    if (editor.kind === 'room' && editor.source) {
      const row = editor.source;
      api<{ room: Room; can_edit: boolean }>('get_room', { name: row.name })
        .then((detail) => {
          if (!live) return;
          if (
            !copy &&
            (!detail.can_edit || detail.room.modified !== row.modified)
          ) {
            setError('场地资料或权限已变化，请关闭并刷新后重试。');
            return;
          }
          const { code, ...profile } = row.profile;
          const body = detail.room;
          form.setFieldsValue({
            ...body,
            resource_name: copy
              ? (body.resource_name || '') + '（副本）'
              : body.resource_name,
            enabled: copy ? false : !!body.enabled,
            display_label: copy ? '' : body.display_label,
            native_service_unit: copy ? undefined : body.native_service_unit,
            profile: {
              ...profile,
              capacity: profile.capacity || 1,
              hours: profile.hours || [],
              projects: profile.projects || [],
              bookable: profile.bookable !== 0,
            },
          });
          setReady(true);
        })
        .catch((e) => {
          if (live) setError(errorMessage(e));
        })
        .finally(() => {
          if (live) setLoading(false);
        });
    }
    if (existing && source)
      impact(source.name, editor.kind)
        .then((v) => {
          if (live) setReview(v);
        })
        .catch((e) => {
          if (live) setError(errorMessage(e));
        });
    return () => {
      live = false;
    };
  }, [form, editor, copy, source, existing]);
  const blocked = !!(review?.blocked.length && (room || !enabled));
  const depts = options.choices[company] || [];
  const areas = options.areas.filter(
    (a) => a.enabled && a.company === company && a.department === department,
  );
  const close = () => {
    if (working.current) return;
    if (dirty.current)
      modal.confirm({
        title: '放弃尚未保存的资料？',
        okText: '放弃',
        cancelText: '继续编辑',
        onOk: onClose,
      });
    else onClose();
  };
  const submit = async (
    values: Record<string, unknown> & { profile?: Profile },
  ) => {
    if (working.current || !ready || blocked) return false;
    working.current = true;
    setBusy(true);
    setError('');
    try {
      if (existing && source) {
        const result = await impact(source.name, editor.kind);
        setReview(result);
        if ((room || !values.enabled) && result.blocked.length) return false;
        if (
          (source.enabled && !values.enabled) ||
          (room &&
            editor.source?.profile.bookable !== 0 &&
            values.profile?.bookable === false)
        ) {
          const ok = await new Promise<boolean>((resolve) =>
            modal.confirm({
              title: !values.enabled
                ? '确认停用此资源？'
                : '确认暂停场地预约？',
              content: <ImpactNotice value={result} />,
              okText: '确认变更',
              okButtonProps: { danger: true },
              onOk: () => resolve(true),
              onCancel: () => resolve(false),
            }),
          );
          if (!ok) return false;
        }
      }
      if (editor.kind === 'room') {
        const fields = Object.fromEntries(
          options.write_fields
            .filter(
              (k) =>
                (k in values ||
                  [
                    'area',
                    'native_service_unit',
                    'display_label',
                    'notes',
                  ].includes(k)) &&
                (options.read_fields.includes(k) || !existing) &&
                (!['area', 'native_service_unit'].includes(k) ||
                  options.link_fields.includes(
                    k as 'area' | 'native_service_unit',
                  )),
            )
            .map((k) => [k, values[k] ?? '']),
        );
        const profile: Profile | undefined = writablePolicy
          ? {
              ...values.profile,
              projects: values.profile?.projects || [],
              hours: values.profile?.hours || [],
            }
          : undefined;
        await save(fields, copy ? undefined : editor.source, profile);
      } else {
        const {
          company,
          department,
          area_name,
          display_label,
          enabled,
          notes,
        } = values;
        await saveArea(
          {
            company,
            department,
            area_name,
            display_label,
            enabled,
            notes: notes || '',
          },
          editor.source,
        );
      }
      message.success(room ? '治疗场地已保存' : '治疗区域已保存');
      dirty.current = false;
      onSaved();
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      working.current = false;
      setBusy(false);
    }
  };
  const name = room ? '治疗场地' : '治疗区域';
  return (
    <DrawerForm
      open
      form={form}
      width={room ? 'min(820px,100%)' : 'min(610px,100%)'}
      initialValues={init}
      onFinish={submit}
      title={
        <span className={s.title}>
          {copy ? <CopyOutlined /> : <EnvironmentOutlined />}
          {copy ? '复制' : existing ? '编辑' : '新增'}
          {name}
          {room && existing && editor.source?.profile.code && (
            <Tag>{editor.source.profile.code}</Tag>
          )}
        </span>
      }
      drawerProps={{
        destroyOnHidden: true,
        maskClosable: !busy,
        styles: { body: { background: '#f5f8fa', padding: 16 } },
      }}
      disabled={busy || !ready}
      scrollToFirstError={{ block: 'center', focus: true }}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      submitter={{
        searchConfig: { submitText: '保存' + (room ? '场地' : '区域') },
        submitButtonProps: { disabled: !ready || blocked, loading: busy },
        resetButtonProps: { disabled: busy },
      }}
      onValuesChange={(change) => {
        dirty.current = true;
        setError('');
        if ('company' in change) {
          const items = options.choices[change.company] || [];
          form.setFieldsValue({
            department: items.length === 1 ? items[0] : undefined,
            area: undefined,
            native_service_unit: undefined,
            profile: { projects: [] },
          });
        }
        if ('department' in change)
          form.setFieldsValue({ area: undefined, profile: { projects: [] } });
      }}
    >
      <div className={s.stack}>
        {error && (
          <Alert showIcon type="error" title={error} className={s.sticky} />
        )}
        {loading && <Spin />}
        {copy && (
          <Alert
            showIcon
            type="info"
            title="副本将生成新编码，默认停用。请核对实际位置、大屏代号及服务单元。"
          />
        )}
        {existing && review && (room || !enabled) && (
          <ImpactNotice value={review} />
        )}
        {ready && (
          <>
            <ProCard
              title={room ? '场地与归属' : '区域与归属'}
              size="small"
              variant="outlined"
              extra={
                room && !existing && <Tag color="cyan">保存时自动编码</Tag>
              }
            >
              <div className={s.fields}>
                <ProFormText
                  name={room ? 'resource_name' : 'area_name'}
                  disabled={room && !allowed('resource_name')}
                  label={room ? '场地名称' : '区域名称'}
                  placeholder={room ? '如 PT 运动治疗大厅' : '如 门诊康复一区'}
                  rules={required}
                  fieldProps={{ maxLength: 140 }}
                />
                {room ? (
                  <ProFormSelect
                    name={['profile', 'kind']}
                    label="场地类型"
                    options={choices(options.kinds)}
                  />
                ) : (
                  <ProFormText
                    label="大屏区域名称"
                    name="display_label"
                    rules={required}
                    fieldProps={{ maxLength: 140 }}
                  />
                )}
                <ProFormSelect
                  name="company"
                  label="所属机构"
                  rules={required}
                  disabled={(!room && existing) || !allowed('company')}
                  showSearch
                  options={choices(options.companies)}
                />
                <ProFormSelect
                  name="department"
                  label="医疗科室"
                  rules={required}
                  disabled={
                    (!room && existing) || !allowed('department') || !company
                  }
                  showSearch
                  options={choices(depts)}
                  extra={
                    company && !depts.length
                      ? '该机构暂无可选科室，请核对科室管理中的关联。'
                      : undefined
                  }
                />
                {room && allowed('area') && options.can_read_area && (
                  <ProFormSelect
                    name="area"
                    label="治疗区域"
                    disabled={!department}
                    options={areas.map((a) => ({
                      value: a.name,
                      label: a.area_name,
                    }))}
                    placeholder="未分区"
                    extra={
                      department && !areas.length
                        ? '可在「治疗区域」页签新增。'
                        : undefined
                    }
                  />
                )}
                {room && allowed('display_label') && (
                  <ProFormText
                    name="display_label"
                    label="大屏资源代号"
                    placeholder="如 PT-01"
                    fieldProps={{ maxLength: 140 }}
                  />
                )}
                {room && writablePolicy && (
                  <>
                    <ProFormText
                      name={['profile', 'building']}
                      label="楼栋"
                      placeholder="如 康复楼"
                      fieldProps={{ maxLength: 60 }}
                    />
                    <div className={s.fields}>
                      <ProFormText
                        name={['profile', 'floor']}
                        label="楼层"
                        fieldProps={{ maxLength: 60 }}
                      />
                      <ProFormText
                        name={['profile', 'room_no']}
                        label="房间号"
                        fieldProps={{ maxLength: 60 }}
                      />
                    </div>
                  </>
                )}
              </div>
            </ProCard>
            {room && writablePolicy && (
              <ProCard
                title="预约规则"
                variant="outlined"
                size="small"
                extra={<ClockCircleOutlined />}
              >
                <div className={s.fields}>
                  <ProFormSwitch
                    name={['profile', 'bookable']}
                    label="允许预约"
                    extra={
                      enabled
                        ? '仍须通过项目、人员和时段核验'
                        : '场地停用期间不可预约'
                    }
                  />
                  <ProFormDigit
                    name={['profile', 'capacity']}
                    label="同时容纳人数"
                    min={1}
                    max={10000}
                    rules={required}
                    fieldProps={{ precision: 0, addonAfter: '人' }}
                  />
                </div>
                {options.link_fields.includes('native_service_unit') &&
                  allowed('native_service_unit') && (
                    <ProFormSelect
                      name="native_service_unit"
                      showSearch
                      label="关联医疗服务单元"
                      placeholder="选填，关联后同时校验共享容量"
                      disabled={!company}
                      params={{ company }}
                      request={({ keyWords, company: c }) =>
                        links('native_service_unit', keyWords || '', c)
                      }
                    />
                  )}
                <ProFormSelect
                  label="适用治疗项目"
                  mode="multiple"
                  name={['profile', 'projects']}
                  placeholder="不限本机构科室的可执行项目"
                  showSearch
                  disabled={!department || !options.can_projects}
                  params={{ company, department }}
                  request={async ({ company: c, department: d }) =>
                    c && d && options.can_projects
                      ? workspace<Pick[]>('projects', {
                          company: c,
                          department: d,
                        })
                      : []
                  }
                  fieldProps={{ maxTagCount: 4, optionFilterProp: 'label' }}
                />
                <div className={s.hoursLabel}>
                  每周开放时间{' '}
                  <small>留空表示全天开放，时段需包含场地准备时间</small>
                </div>
                <datalist id="resource-times">
                  {times.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
                <ProFormList
                  name={['profile', 'hours']}
                  max={14}
                  creatorButtonProps={{ creatorButtonText: '添加开放时段' }}
                  creatorRecord={() => ({ ...defaults })}
                  copyIconProps={false}
                >
                  <div className={s.hours}>
                    <ProFormCheckbox.Group
                      name="days"
                      label="开放星期"
                      options={days.map((label, i) => ({
                        label,
                        value: i + 1,
                      }))}
                      rules={required}
                    />
                    <ProFormText
                      label="开始"
                      name="start"
                      fieldProps={timeProps}
                      rules={required}
                    />
                    <ProFormText
                      label="结束"
                      name="end"
                      fieldProps={timeProps}
                      rules={required}
                    />
                  </div>
                </ProFormList>
                {bookable === false && (
                  <Alert
                    title="暂停期间不能新约，历史记录保留。"
                    type="info"
                    showIcon
                  />
                )}
              </ProCard>
            )}
            <ProCard title="使用设置" size="small" variant="outlined">
              {allowed('enabled') && (
                <ProFormSwitch label="启用" name="enabled" />
              )}
              {allowed('notes') && (
                <ProFormTextArea
                  label={room ? '资源说明' : '区域说明'}
                  name="notes"
                  fieldProps={{
                    maxLength: room ? 2000 : 500,
                    showCount: true,
                    rows: 2,
                  }}
                />
              )}
            </ProCard>
          </>
        )}
      </div>
    </DrawerForm>
  );
}
