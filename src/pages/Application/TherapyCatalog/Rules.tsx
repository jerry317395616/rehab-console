import {
  AuditOutlined,
  ClockCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  ExperimentOutlined,
  HomeOutlined,
  MedicineBoxOutlined,
  PlusOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import {
  Button,
  Checkbox,
  DatePicker,
  InputNumber,
  Radio,
  Select,
  Space,
  Switch,
  TimePicker,
} from 'antd';
import dayjs from 'dayjs';
import calendar from '../DateRange.module.css';
import s from './Center.module.css';
import { Lookup } from './Checks';
import type { Booking, Slot } from './service';

const choices = [
  ['普通治疗', MedicineBoxOutlined],
  ['设备治疗', ExperimentOutlined],
  ['团体治疗', TeamOutlined],
  ['床旁治疗', HomeOutlined],
  ['康复评估', AuditOutlined],
  ['自定义', EditOutlined],
] as const;
export function Presets({
  selected,
  pick,
  group,
  assessment,
}: {
  selected: number;
  pick: (n: number) => void;
  group: boolean;
  assessment: boolean;
}) {
  return (
    <div className={s.presets}>
      {choices.map(([label, Icon], n) => (
        <button
          type="button"
          disabled={(n === 2 && !group) || (n === 4 && !assessment)}
          key={label}
          aria-pressed={selected === n}
          onClick={() => pick(n)}
          className={s.preset}
        >
          <Icon aria-hidden />
          {label}
        </button>
      ))}
    </div>
  );
}
export function Rules({
  value,
  onChange,
  day,
  duration,
}: {
  value: Booking;
  onChange: (v: Booking) => void;
  day?: string;
  duration: number;
}) {
  const slots = value.rehab_fixed_slots;
  const change = (patch: Partial<Booking>) => onChange({ ...value, ...patch });
  const patch = (index: number, v: Partial<Slot>) =>
    change({
      rehab_fixed_slots: slots.map((r, i) =>
        i === index ? { ...r, ...v } : r,
      ),
    });
  const add = () => {
    const last = slots.at(-1);
    change({
      rehab_fixed_slots: [
        ...slots,
        {
          enabled: 1,
          company: last?.company || '',
          department: last?.department || '',
          weekday: last
            ? (Number(last.weekday) + 1) % 7
            : (dayjs(day).day() + 6) % 7,
          valid_from: last?.valid_from || dayjs(day).format('YYYY-MM-DD'),
          valid_to:
            last?.valid_to || dayjs(day).add(1, 'month').format('YYYY-MM-DD'),
          starts_at: last?.starts_at || '08:00:00',
          ends_at:
            last?.ends_at ||
            dayjs(day)
              .startOf('day')
              .add(480 + (duration || 30), 'minute')
              .format('HH:mm:ss'),
        },
      ],
    });
  };
  return (
    <div className={s.card}>
      <div className={s.between}>
        <h3>
          <ClockCircleOutlined /> 预约时段与容量
        </h3>
        <span className={s.muted}>保存后用于新预约，仍需匹配排班和资源</span>
      </div>
      <div className={s.tools}>
        <span>预约方式</span>
        <Radio.Group
          optionType="button"
          value={value.rehab_fixed_slots_only}
          onChange={(e) => change({ rehab_fixed_slots_only: e.target.value })}
          options={[
            { value: 0, label: '按排班' },
            { value: 1, label: '仅固定时段' },
          ]}
        />
        <Checkbox
          checked={!!value.rehab_group_enabled}
          onChange={(e) =>
            change({
              rehab_group_enabled: Number(e.target.checked),
              rehab_group_capacity: e.target.checked
                ? Math.max(2, value.rehab_group_capacity)
                : value.rehab_group_capacity,
            })
          }
        >
          允许团体预约
        </Checkbox>
        {!!value.rehab_group_enabled && (
          <Space wrap>
            <span>人数上限</span>
            <InputNumber
              aria-label="人数上限"
              min={2}
              max={50}
              precision={0}
              value={value.rehab_group_capacity}
              onChange={(v) => change({ rehab_group_capacity: Number(v) })}
            />
            <Select
              aria-label="团体设备使用"
              value={value.rehab_group_equipment_mode}
              options={[
                { value: 'PerPatient', label: '每人独立设备' },
                { value: 'Shared', label: '团体共用设备' },
              ]}
              onChange={(v) => change({ rehab_group_equipment_mode: v })}
            />
          </Space>
        )}
      </div>
      {!!value.rehab_fixed_slots_only && (
        <>
          <span className={s.muted}>
            仅允许与配置完全一致的起止时间。请按站点时区填写，时段长度应符合治疗时长。
          </span>
          {slots.map((r, i) => (
            <div key={r.name || i} className={s.slot}>
              <div className={s.between}>
                <Switch
                  checked={!!r.enabled}
                  checkedChildren="启用"
                  unCheckedChildren="停用"
                  onChange={(v) => patch(i, { enabled: Number(v) })}
                />
                <Select
                  aria-label="星期"
                  value={Number(r.weekday)}
                  options={Array.from('一二三四五六日', (v, index) => ({
                    value: index,
                    label: `周${v}`,
                  }))}
                  onChange={(v) => patch(i, { weekday: v })}
                />
              </div>
              <TimePicker.RangePicker
                aria-label="固定起止时间"
                allowClear={false}
                format="HH:mm"
                value={[
                  dayjs(`2000-01-01 ${r.starts_at}`),
                  dayjs(`2000-01-01 ${r.ends_at}`),
                ]}
                onChange={(v) => {
                  if (v?.[0] && v[1])
                    patch(i, {
                      starts_at: v[0].format('HH:mm:00'),
                      ends_at: v[1].format('HH:mm:00'),
                    });
                }}
              />
              <DatePicker.RangePicker
                classNames={{ popup: { root: calendar.datePopup } }}
                allowClear={false}
                value={[dayjs(r.valid_from), dayjs(r.valid_to)]}
                onChange={(v) => {
                  if (v?.[0] && v[1])
                    patch(i, {
                      valid_from: v[0].format('YYYY-MM-DD'),
                      valid_to: v[1].format('YYYY-MM-DD'),
                    });
                }}
              />
              <div className={s.span}>
                <div className={s.tools}>
                  <Lookup
                    field="company"
                    value={r.company}
                    placeholder="机构（必填）"
                    onChange={(v) =>
                      patch(i, {
                        company: v || '',
                        department: '',
                        room: '',
                        assigned_to: '',
                      })
                    }
                  />
                  <Lookup
                    field="department"
                    company={r.company}
                    value={r.department}
                    disabled={!r.company}
                    placeholder="科室（必填）"
                    onChange={(v) =>
                      patch(i, {
                        department: v || '',
                        room: '',
                        assigned_to: '',
                      })
                    }
                  />
                  <Lookup
                    field="room"
                    value={r.room}
                    placeholder="默认场地（选填）"
                    onChange={(v) => patch(i, { room: v || '' })}
                  />
                  <Lookup
                    field="assigned_to"
                    value={r.assigned_to}
                    placeholder="默认治疗师（选填）"
                    onChange={(v) => patch(i, { assigned_to: v || '' })}
                  />
                  <Button
                    danger
                    type="text"
                    aria-label="移除时段"
                    icon={<DeleteOutlined />}
                    onClick={() =>
                      change({
                        rehab_fixed_slots: slots.filter((_, j) => i !== j),
                      })
                    }
                  />
                </div>
              </div>
            </div>
          ))}
          <Button
            type="dashed"
            icon={<PlusOutlined />}
            disabled={slots.length >= 100}
            onClick={add}
          >
            添加固定时段
          </Button>
        </>
      )}
      {!value.rehab_fixed_slots_only && slots.length > 0 ? (
        <span className={s.muted}>
          已保留 {slots.length} 条固定时段，当前不限制预约时间。
        </span>
      ) : null}
    </div>
  );
}
